//! Generic client-defined extension kinds. These carry client-defined record
//! types so a new client feature does NOT need a new wasm: the record type is a
//! versioned dotted name (`freecord.poll.v1`) validated here, and the payload is
//! an opaque, depth- and size-capped JSON value. Entries still flow through the
//! normal `Entry::check` path (signature, ACL, policy epoch, rows cap, rev,
//! tombstone) — only the hook is new. Names under `freecord.core.*` are reserved
//! for native kinds and are rejected here.
use super::Spec;
use crate::{require, Entry, ResultOf, Scope};
use freenet_stdlib::prelude::ContractError;
use serde::Deserialize;

/// Maximum serialized size of the `p` payload, in bytes. Kept well under
/// `data_max` so the envelope (`t`/`s`/JSON syntax) always fits.
const MAX_PAYLOAD: usize = 4096;
/// Maximum JSON nesting depth of the `p` payload (scalars are depth 0).
const MAX_DEPTH: usize = 8;
/// Highest allowed schema version (`s`).
const MAX_SCHEMA: u32 = 9999;

/// A JSON object with no fields: the tombstone payload for `delete`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Empty {}

/// The extension envelope: a versioned record type plus an opaque payload.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Ext {
    t: String,
    s: u32,
    p: serde_json::Value,
}

fn parse_data<T: serde::de::DeserializeOwned>(e: &Entry) -> ResultOf<T> {
    serde_json::from_str(&e.data).map_err(|_| ContractError::InvalidUpdate)
}

/// Record type: lowercase ascii/digits/dots/_/-, 3..=64 chars, must contain a
/// dot and end in `.v<digits>` (a client-owned version).
fn type_ok(s: &str) -> bool {
    if !(3..=64).contains(&s.len()) {
        return false;
    }
    if !s
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'_' || b == b'-')
    {
        return false;
    }
    let i = match s.rfind('.') {
        Some(i) => i,
        None => return false,
    };
    let tail = &s[i + 1..];
    tail.len() >= 2 && tail.starts_with('v') && tail[1..].bytes().all(|b| b.is_ascii_digit())
}

/// Recursive JSON nesting depth.
fn depth(v: &serde_json::Value) -> usize {
    match v {
        serde_json::Value::Array(a) => 1 + a.iter().map(depth).max().unwrap_or(0),
        serde_json::Value::Object(m) => 1 + m.values().map(depth).max().unwrap_or(0),
        _ => 0,
    }
}

fn ext_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "delete" => {
            let _: Empty = parse_data(e)?;
            Ok(())
        }
        "set" => {
            let d: Ext = parse_data(e)?;
            require(type_ok(&d.t))?;
            require(!d.t.starts_with("freecord.core."))?;
            require((1..=MAX_SCHEMA).contains(&d.s))?;
            let p = serde_json::to_string(&d.p).map_err(|_| ContractError::InvalidUpdate)?;
            require(p.len() <= MAX_PAYLOAD)?;
            require(depth(&d.p) <= MAX_DEPTH)?;
            Ok(())
        }
        _ => require(false),
    }
}

// Row caps keep rows * (data_max + ~500 fixed metadata) comfortably under the
// 6MB state cap.
pub const SPECS: &[Spec] = &[
    Spec {
        name: "ext",
        rows: 512,
        global: true, // one community-wide store, member-writable via policy.write
        owner_only: false,
        open_auth: false, // membership cert required (normal member ACL path)
        evict: false,
        ops: &["set", "delete"],
        fixed_id: None,
        data_max: 8192,
        hook: Some(ext_hook),
    },
    Spec {
        name: "ext_channel",
        rows: 512,
        global: false, // per-channel store; channel id is the scope slot
        owner_only: false,
        open_auth: false,
        evict: false,
        ops: &["set", "delete"],
        fixed_id: None,
        data_max: 8192,
        hook: Some(ext_hook),
    },
];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Entry;

    fn owner() -> String {
        "K".repeat(43)
    }
    fn scope(kind: &str) -> Scope {
        ("freecord.v2".into(), owner(), kind.into(), "main".into())
    }
    fn e(who: &str, id: &str, op: &str, data: &str) -> Entry {
        Entry {
            who: who.into(),
            id: id.into(),
            op: op.into(),
            t: 1,
            rev: 1,
            data: data.into(),
            auth: vec![],
            policy: "p".into(),
            sig: "s".into(),
        }
    }

    #[test]
    fn specs_are_coherent() {
        for s in SPECS {
            assert!(s.rows > 0 && !s.ops.is_empty(), "{}", s.name);
            assert!(s.data_max <= 100000, "{}", s.name);
            assert!(
                s.name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'),
                "{}",
                s.name
            );
            assert!(!(s.owner_only && s.open_auth), "{}", s.name);
        }
    }

    #[test]
    fn ext_accepts_valid_type() {
        let s = scope("ext");
        let ok = r#"{"t":"freecord.poll.v1","s":1,"p":{"question":"x"}}"#;
        assert!(ext_hook(&e(&owner(), "e1", "set", ok), &s).is_ok());
        // the per-channel family shares the same hook
        let cs = scope("ext_channel");
        assert!(ext_hook(&e(&owner(), "e1", "set", ok), &cs).is_ok());
        // dotted/dashed/_ types and max schema are fine
        let nested = r#"{"t":"a-b_c.d.e2.v9999","s":9999,"p":[1,[2,[3,"x"]]]}"#;
        assert!(ext_hook(&e(&owner(), "e2", "set", nested), &s).is_ok());
    }

    #[test]
    fn ext_rejects_bad_types() {
        let s = scope("ext");
        // no dot
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"freecord","s":1,"p":{}}"#), &s).is_err());
        // dot but no version
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"freecord.poll","s":1,"p":{}}"#), &s).is_err());
        // version without digits
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"freecord.poll.v","s":1,"p":{}}"#), &s).is_err());
        // too short
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"a.b","s":1,"p":{}}"#), &s).is_err());
        // uppercase anywhere
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"Freecord.poll.v1","s":1,"p":{}}"#), &s).is_err());
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"freecord.poll.V1","s":1,"p":{}}"#), &s).is_err());
        // too long (65 chars)
        let long = format!(r#"{{"t":"{}","s":1,"p":{{}}}}"#, "a".repeat(65));
        assert!(ext_hook(&e(&owner(), "e1", "set", &long), &s).is_err());
    }

    #[test]
    fn ext_rejects_reserved_prefix() {
        let s = scope("ext");
        let reserved = r#"{"t":"freecord.core.poll.v1","s":1,"p":{}}"#;
        assert!(ext_hook(&e(&owner(), "e1", "set", reserved), &s).is_err());
    }

    #[test]
    fn ext_rejects_oversize_and_deep_payload() {
        let s = scope("ext");
        // schema out of range
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"a.b.v1","s":0,"p":{}}"#), &s).is_err());
        assert!(ext_hook(&e(&owner(), "e1", "set", r#"{"t":"a.b.v1","s":10000,"p":{}}"#), &s).is_err());
        // oversized payload (> MAX_PAYLOAD bytes)
        let big = format!(r#"{{"t":"a.b.v1","s":1,"p":"{}"}}"#, "x".repeat(5000));
        assert!(ext_hook(&e(&owner(), "e1", "set", &big), &s).is_err());
        // too deep (10 nested arrays > MAX_DEPTH)
        let deep = format!(r#"{{"t":"a.b.v1","s":1,"p":{} }}"#, "[[[[[[[[[[1]]]]]]]]]]");
        assert!(ext_hook(&e(&owner(), "e1", "set", &deep), &s).is_err());
    }

    #[test]
    fn ext_rejects_unknown_field() {
        let s = scope("ext");
        let bad = r#"{"t":"a.b.v1","s":1,"p":{},"extra":1}"#;
        assert!(ext_hook(&e(&owner(), "e1", "set", bad), &s).is_err());
    }

    #[test]
    fn ext_delete_tombstone() {
        let s = scope("ext");
        assert!(ext_hook(&e(&owner(), "e1", "delete", "{}"), &s).is_ok());
        // delete must be an empty object (no stray fields)
        assert!(ext_hook(&e(&owner(), "e1", "delete", r#"{"t":"a.b.v1"}"#), &s).is_err());
        // unknown op fails closed
        assert!(ext_hook(&e(&owner(), "e1", "edit", "{}"), &s).is_err());
    }
}
