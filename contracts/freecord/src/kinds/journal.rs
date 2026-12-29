//! FreeJournal operation records (v3): immutable, author-signed operations
//! stored on deterministic per-channel journal segments (`v3j-<segment>-<ch>`).
//! A journal row carries the operation envelope in `data` and is verified with
//! the stable operation signature domain (`op_sig`) so the same logical
//! operation can be indexed onto any chat page without re-signing its content.
use super::Spec;
use crate::{require, Entry, ResultOf, Scope};
use freenet_stdlib::prelude::ContractError;
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JournalOp {
    op: String,
    id: String,
    data: String,
}

fn journal_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    require(e.op == "op")?;
    let d: JournalOp = serde_json::from_str(&e.data).map_err(|_| ContractError::InvalidUpdate)?;
    require(matches!(
        d.op.as_str(),
        "post" | "reaction" | "edit" | "delete"
    ))?;
    require(crate::id(&d.id))?;
    require(d.data.len() <= 99000 && !d.data.is_empty())?;
    Ok(())
}

pub const SPECS: &[Spec] = &[
    Spec {
        name: "journal",
        rows: 512,
        global: false,
        owner_only: false,
        open_auth: false,
        evict: false,
        ops: &["op"],
        fixed_id: None,
        data_max: 100000,
        hook: Some(journal_hook),
    },
];

#[cfg(test)]
mod tests {
    use super::*;
    fn entry(op: &str, data: &str) -> Entry {
        Entry {
            who: "K".repeat(43),
            id: "op1".into(),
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
    fn accepts_valid_op() {
        let s: Scope = ("freecord.v2".into(), "K".repeat(43), "journal".into(), "v3j-0-general".into());
        let d = r#"{"op":"post","id":"m1","data":"{\"k\":\"post\"}"}"#;
        assert!(journal_hook(&entry("op", d), &s).is_ok());
    }
    #[test]
    fn rejects_bad_ops_and_shapes() {
        let s: Scope = ("freecord.v2".into(), "K".repeat(43), "journal".into(), "v3j-0-general".into());
        assert!(journal_hook(&entry("post", r#"{"op":"post","id":"m1","data":"x"}"#), &s).is_err());
        assert!(journal_hook(&entry("op", r#"{"op":"edit","id":"m1","data":"x"}"#), &s).is_ok());
        assert!(journal_hook(&entry("op", r#"{"op":"bogus","id":"m1","data":"x"}"#), &s).is_err());
        assert!(journal_hook(&entry("op", r#"{"op":"post","id":"bad id","data":"x"}"#), &s).is_err());
        assert!(journal_hook(&entry("op", r#"{"op":"post","id":"m1","data":"x","extra":1}"#), &s).is_err());
        let big = format!(r#"{{"op":"post","id":"m1","data":"{}"}}"#, "x".repeat(99001));
        assert!(journal_hook(&entry("op", &big), &s).is_err());
    }
}
