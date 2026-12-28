//! Kinds for the identity domain (v0.3): global identity, devices, recovery,
//! contacts, standalone inbox (mailbox), private group DMs, read state and
//! synced preferences.
//!
//! Every kind here is user-scoped: the scope owner key *is* the user's own key,
//! except `group_dm`, whose owner is the DM creator and whose channel is the
//! group id (a non-global kind). Hooks parse `Entry::data` as strict JSON
//! (`deny_unknown_fields`, bounded strings, `id()`-safe ids) and fail closed.
use super::{Entry, ResultOf, Scope, Spec};
use crate::{id, require};
use freenet_stdlib::prelude::ContractError;
use serde::{de::DeserializeOwned, Deserialize};
use std::collections::BTreeSet;

/// Upper bound for millisecond timestamps in payloads (matches crate `t` bound).
const MAX_TS: u64 = 8_640_000_000_000_000;
/// Upper bound for counters (epoch/sequence), matches crate MAX_COUNTER.
const MAX_EPOCH: u64 = 9_007_199_254_740_991;

/// A 43-char base64url ed25519 public key (also passes `id`).
fn key(s: &str) -> bool {
    s.len() == 43 && id(s)
}

/// Parse the untrusted JSON body of an entry into a strict typed struct.
fn parse_data<T: DeserializeOwned>(e: &Entry) -> ResultOf<T> {
    serde_json::from_str::<T>(&e.data).map_err(|_| ContractError::InvalidUpdate)
}

// ---------------------------------------------------------------------------
// identity — singleton global profile per user.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Identity {
    display_name: String,
    avatar: String, // file id, empty = none
    banner: String, // file id, empty = none
    bio: String,
    pronouns: String,
    created: u64,
}

fn identity_hook(e: &Entry, _: &Scope) -> ResultOf<()> {
    let d = parse_data::<Identity>(e)?;
    require(d.display_name.len() <= 64)?;
    require(d.avatar.is_empty() || id(&d.avatar))?;
    require(d.banner.is_empty() || id(&d.banner))?;
    require(d.bio.len() <= 512)?;
    require(d.pronouns.len() <= 32)?;
    require(d.created <= MAX_TS)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// devices — per-user device registry, keyed by device key.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Device {
    key: String, // device pubkey; the root (owner) vig over this entry signs it
    label: String,
    added: u64,
    revoked: u64, // 0 = active, else revocation timestamp
}

fn device_hook(e: &Entry, _: &Scope) -> ResultOf<()> {
    let d = parse_data::<Device>(e)?;
    require(key(&d.key))?;
    require(e.id == d.key)?;
    require(d.label.len() <= 32)?;
    require(d.added <= MAX_TS && d.revoked <= MAX_TS)?;
    if e.op == "set" {
        require(d.revoked == 0)?;
    } else {
        require(d.revoked > 0 && d.revoked >= d.added)?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// recovery — M-of-N guardian config and approvals.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RecoveryConfig {
    threshold: u32,      // M, 1..=guardians.len()
    guardians: Vec<String>, // N guardian keys, 1..=16
    blob: String,        // id() ref to the encrypted recovery blob, empty = none
    epoch: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Approval {
    request: String, // request id
    target: String,  // new device/root key being recovered to
    epoch: u64,      // config epoch being approved
}

fn recovery_hook(e: &Entry, s: &Scope) -> ResultOf<()> {
    if e.op == "rotate" {
        // Only the owner may (re)configure guardians.
        require(e.who == s.1)?;
        let d = parse_data::<RecoveryConfig>(e)?;
        require(!d.guardians.is_empty() && d.guardians.len() <= 16)?;
        let mut seen = BTreeSet::new();
        for g in &d.guardians {
            require(key(g))?;
            require(seen.insert(g.as_str()))?;
        }
        require(d.threshold >= 1 && d.threshold as usize <= d.guardians.len())?;
        require(d.blob.is_empty() || id(&d.blob))?;
        require(d.epoch <= MAX_EPOCH)?;
    } else {
        // approve: any guardian (open_auth writer, keyed by who == guardian key)
        let d = parse_data::<Approval>(e)?;
        require(id(&d.request))?;
        require(key(&d.target))?;
        require(d.epoch <= MAX_EPOCH)?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// contacts — the user's own cross-community friend list.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Contact {
    peer: String,  // peer identity key
    state: String, // "requested" | "friend" | "blocked" | "none"
    label: String, // optional alias
}

fn contact_hook(e: &Entry, _: &Scope) -> ResultOf<()> {
    let d = parse_data::<Contact>(e)?;
    require(key(&d.peer))?;
    require(e.id == d.peer)?;
    require(matches!(d.state.as_str(), "requested" | "friend" | "blocked" | "none"))?;
    require(d.label.len() <= 32)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// mailbox — standalone inbox, open to senders, owner acks/purges.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MailMsg {
    sender: String, // == entry.who for an inbound message
    sealed: String, // id() of the sealed box, empty = identity-sealed
    ct: String,     // ciphertext envelope
    expiry: u64,    // hint for purge
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MailRef {
    msg: String, // message id being acked
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MailPurge {
    before: u64, // drop messages older than this
}

fn mailbox_hook(e: &Entry, s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "msg" => {
            let d = parse_data::<MailMsg>(e)?;
            require(key(&d.sender) && d.sender == e.who)?;
            require(d.sealed.is_empty() || id(&d.sealed))?;
            require(!d.ct.is_empty() && d.ct.len() <= 3600)?;
            require(d.expiry <= MAX_TS)?;
        }
        "ack" => {
            require(e.who == s.1)?;
            let d = parse_data::<MailRef>(e)?;
            require(id(&d.msg))?;
        }
        _ => {
            // purge
            require(e.who == s.1)?;
            let d = parse_data::<MailPurge>(e)?;
            require(d.before <= MAX_TS)?;
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// group_dm — private group DM; config row ("config") + member + message rows.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GroupConfig {
    name: String,
    members: Vec<String>, // invited keys; owner counts toward the 10 cap
    epoch: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GroupMsg {
    ct: String,     // ciphertext to the group key
    sealed: String, // sealed box id for new members, empty = none
    epoch: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GroupMember {
    key: String,
    epoch: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GroupName {
    name: String,
    epoch: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GroupEpoch {
    epoch: u64,
}

fn group_dm_hook(e: &Entry, s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "create" => {
            require(e.who == s.1)?;
            require(e.id == "config")?;
            let d = parse_data::<GroupConfig>(e)?;
            require(!d.name.is_empty() && d.name.chars().count() <= 32)?;
            require(d.members.len() <= 9)?; // shortcut: +owner = 10, cross-row cap is client-side
            let mut seen = BTreeSet::new();
            for m in &d.members {
                require(key(m) && m != &s.1)?;
                require(seen.insert(m.as_str()))?;
            }
            require(d.epoch <= MAX_EPOCH)?;
        }
        "rename" => {
            require(e.who == s.1)?;
            require(e.id == "config")?;
            let d = parse_data::<GroupName>(e)?;
            require(!d.name.is_empty() && d.name.chars().count() <= 32)?;
            require(d.epoch <= MAX_EPOCH)?;
        }
        "msg" => {
            require(e.id != "config")?;
            let d = parse_data::<GroupMsg>(e)?;
            require(!d.ct.is_empty() && d.ct.len() <= 3600)?;
            require(d.sealed.is_empty() || id(&d.sealed))?;
            require(d.epoch <= MAX_EPOCH)?;
        }
        "add" | "remove" => {
            require(e.who == s.1)?;
            let d = parse_data::<GroupMember>(e)?;
            require(key(&d.key))?;
            require(e.id == d.key)?;
            require(d.epoch <= MAX_EPOCH)?;
        }
        "leave" => {
            require(e.id == e.who)?;
            let d = parse_data::<GroupEpoch>(e)?;
            require(d.epoch <= MAX_EPOCH)?;
        }
        _ => require(false)?,
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// read_state — one read marker per channel.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadState {
    channel: String, // channel id, == entry.id
    at: u64,         // last-read timestamp
}

fn read_state_hook(e: &Entry, _: &Scope) -> ResultOf<()> {
    let d = parse_data::<ReadState>(e)?;
    require(id(&d.channel))?;
    require(e.id == d.channel)?;
    require(d.at <= MAX_TS)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// preferences — synced settings blob with a strict key/value whitelist.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Prefs {
    theme: String, // "light" | "dark" | "system"
    locale: String, // short language tag
    // Bit flags, bounded by the u32 type; no semantic mask to enforce.
    #[allow(dead_code)]
    notifications: u32,
    #[allow(dead_code)]
    accessibility: u32,
}

fn prefs_hook(e: &Entry, _: &Scope) -> ResultOf<()> {
    let d = parse_data::<Prefs>(e)?;
    require(matches!(d.theme.as_str(), "light" | "dark" | "system"))?;
    require(!d.locale.is_empty() && d.locale.len() <= 16)?;
    require(
        d.locale
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'),
    )?;
    Ok(())
}

/// Row-×-`data_max` budget against the 6,000,000-byte state cap: every row also
/// carries ~400 bytes of fixed metadata (keys, sigs, policy), so each kind
/// keeps `rows * (data_max + 500)` comfortably under the cap.
pub const SPECS: &[Spec] = &[
    Spec {
        name: "identity",
        rows: 1,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["set"],
        fixed_id: Some("identity"),
        data_max: 2048,
        hook: Some(identity_hook),
    },
    Spec {
        name: "devices",
        rows: 16,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["set", "revoke"],
        fixed_id: None,
        data_max: 512,
        hook: Some(device_hook),
    },
    Spec {
        name: "recovery",
        rows: 64,
        global: true,
        owner_only: false, // guardians must also write approvals
        open_auth: true,   // guardians are writers, identified by key, no cert
        evict: false,
        ops: &["rotate", "approve"],
        fixed_id: None,
        data_max: 2048,
        hook: Some(recovery_hook),
    },
    Spec {
        name: "contacts",
        rows: 512,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["set"],
        fixed_id: None,
        data_max: 256,
        hook: Some(contact_hook),
    },
    Spec {
        name: "mailbox",
        rows: 256,
        global: true,
        owner_only: false, // non-owners must be able to send
        open_auth: true,   // any sender may drop a message, no membership cert
        evict: true,
        ops: &["msg", "ack", "purge"],
        fixed_id: None,
        data_max: 4096,
        hook: Some(mailbox_hook),
    },
    Spec {
        name: "group_dm",
        rows: 512,
        global: false, // one scope per group; channel = group id
        owner_only: false,
        open_auth: true, // members are write-list keys, no community cert
        evict: true,
        ops: &["create", "msg", "add", "remove", "leave", "rename"],
        fixed_id: None,
        data_max: 4096,
        hook: Some(group_dm_hook),
    },
    Spec {
        name: "read_state",
        rows: 512,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["mark"],
        fixed_id: None,
        data_max: 256,
        hook: Some(read_state_hook),
    },
    Spec {
        name: "preferences",
        rows: 1,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["set"],
        fixed_id: Some("prefs"),
        data_max: 1024,
        hook: Some(prefs_hook),
    },
];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Entry;

    fn user() -> Scope {
        ("freecord.v2".into(), key43(), "identity".into(), "main".into())
    }
    fn key43() -> String {
        "A".repeat(43)
    }
    fn entry(who: &str, id: &str, op: &str, data: &str) -> Entry {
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
            assert!(!s.name.is_empty() && s.rows > 0 && !s.ops.is_empty());
            assert!(s.data_max <= 100000 && !(s.owner_only && s.open_auth));
            assert!(s.name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'));
        }
    }

    #[test]
    fn identity_accepts_and_rejects() {
        let s = user();
        let ok = entry(&key43(), "identity", "set", r#"{"display_name":"Ada","avatar":"a1","banner":"","bio":"hi","pronouns":"they/them","created":1700000000000}"#);
        assert!(identity_hook(&ok, &s).is_ok());
        let bad = entry(&key43(), "identity", "set", r#"{"display_name":"Ada","avatar":"bad url","banner":"","bio":"","pronouns":"","created":1}"#);
        assert!(identity_hook(&bad, &s).is_err());
        let unknown = entry(&key43(), "identity", "set", r#"{"display_name":"A","x":1}"#);
        assert!(identity_hook(&unknown, &s).is_err());
        let huge = format!(r#"{{"display_name":"","bio":"{}","pronouns":"","created":0}}"#, "x".repeat(513));
        assert!(identity_hook(&entry(&key43(), "identity", "set", &huge), &s).is_err());
    }

    #[test]
    fn devices_accepts_and_rejects() {
        let s = user();
        let k = key43();
        let set = format!(r#"{{"key":"{k}","label":"phone","added":5,"revoked":0}}"#);
        assert!(device_hook(&entry(&key43(), &k, "set", &set), &s).is_ok());
        let revoke = format!(r#"{{"key":"{k}","label":"phone","added":5,"revoked":6}}"#);
        assert!(device_hook(&entry(&key43(), &k, "revoke", &revoke), &s).is_ok());
        let early = format!(r#"{{"key":"{k}","label":"phone","added":5,"revoked":4}}"#);
        assert!(device_hook(&entry(&key43(), &k, "revoke", &early), &s).is_err());
        // key must match row id
        assert!(device_hook(&entry(&key43(), "other", "set", &set), &s).is_err());
    }

    #[test]
    fn recovery_rotate_owner_only_and_threshold() {
        let s = user();
        let g1 = key43();
        let g2 = "B".repeat(43);
        let cfg = format!(r#"{{"threshold":2,"guardians":["{g1}","{g2}"],"blob":"","epoch":1}}"#);
        assert!(recovery_hook(&entry(&key43(), "c", "rotate", &cfg), &s).is_ok());
        // non-owner cannot rotate
        assert!(recovery_hook(&entry(&g2, "c", "rotate", &cfg), &s).is_err());
        // threshold > guardians
        let bad = format!(r#"{{"threshold":3,"guardians":["{g1}","{g2}"],"blob":"","epoch":1}}"#);
        assert!(recovery_hook(&entry(&key43(), "c", "rotate", &bad), &s).is_err());
        // duplicate guardian
        let dup = format!(r#"{{"threshold":1,"guardians":["{g1}","{g1}"],"blob":"","epoch":1}}"#);
        assert!(recovery_hook(&entry(&key43(), "c", "rotate", &dup), &s).is_err());
    }

    #[test]
    fn recovery_approve_open() {
        let s = user();
        let g = "B".repeat(43);
        let app = format!(r#"{{"request":"req1","target":"{g}","epoch":1}}"#);
        assert!(recovery_hook(&entry(&key43(), "a1", "approve", &app), &s).is_ok());
        let bad = r#"{"request":"req1","target":"nope","epoch":1}"#;
        assert!(recovery_hook(&entry(&g, "a2", "approve", bad), &s).is_err());
    }

    #[test]
    fn contacts_accepts_and_rejects() {
        let s = user();
        let k = key43();
        let ok = format!(r#"{{"peer":"{k}","state":"friend","label":""}}"#);
        assert!(contact_hook(&entry(&key43(), &k, "set", &ok), &s).is_ok());
        let bad_state = format!(r#"{{"peer":"{k}","state":"enemy","label":""}}"#);
        assert!(contact_hook(&entry(&key43(), &k, "set", &bad_state), &s).is_err());
        let bad_peer = r#"{"peer":"x","state":"friend","label":""}"#;
        assert!(contact_hook(&entry(&key43(), &k, "set", bad_peer), &s).is_err());
    }

    #[test]
    fn mailbox_msg_open_ack_and_purge_owner_only() {
        let s = user();
        let sender = "B".repeat(43);
        let msg = format!(r#"{{"sender":"{sender}","sealed":"","ct":"cipher","expiry":9}}"#);
        assert!(mailbox_hook(&entry(&sender, "m1", "msg", &msg), &s).is_ok());
        let empty = format!(r#"{{"sender":"{sender}","sealed":"","ct":"","expiry":9}}"#);
        assert!(mailbox_hook(&entry(&sender, "m2", "msg", &empty), &s).is_err());
        // sender must equal who
        assert!(mailbox_hook(&entry(&key43(), "m3", "msg", &msg), &s).is_err());
        // ack / purge only by owner
        assert!(mailbox_hook(&entry(&key43(), "a", "ack", r#"{"msg":"m1"}"#), &s).is_ok());
        assert!(mailbox_hook(&entry(&sender, "a2", "ack", r#"{"msg":"m1"}"#), &s).is_err());
        assert!(mailbox_hook(&entry(&key43(), "p", "purge", r#"{"before":7}"#), &s).is_ok());
        assert!(mailbox_hook(&entry(&sender, "p2", "purge", r#"{"before":7}"#), &s).is_err());
    }

    #[test]
    fn group_dm_create_and_msg() {
        let s = user();
        let owner = key43();
        let m = "B".repeat(43);
        let cfg = format!(r#"{{"name":"Friends","members":["{m}"],"epoch":1}}"#);
        assert!(group_dm_hook(&entry(&owner, "config", "create", &cfg), &s).is_ok());
        // non-owner cannot create
        assert!(group_dm_hook(&entry(&m, "config", "create", &cfg), &s).is_err());
        // member cap: > 9 invited members rejected
        let mut members = Vec::new();
        for i in 0..10 {
            members.push(format!(r#""{}""#, "C".repeat(40) + &i.to_string()));
        }
        let many = format!(r#"{{"name":"Big","members":[{}],"epoch":1}}"#, members.join(","));
        assert!(group_dm_hook(&entry(&owner, "config", "create", &many), &s).is_err());
        // message
        let msg = r#"{"ct":"cipher","sealed":"","epoch":1}"#;
        assert!(group_dm_hook(&entry(&m, "msg1", "msg", msg), &s).is_ok());
        assert!(group_dm_hook(&entry(&m, "config", "msg", msg), &s).is_err());
        // add only by owner, keyed by member key
        let add = format!(r#"{{"key":"{m}","epoch":1}}"#);
        assert!(group_dm_hook(&entry(&owner, &m, "add", &add), &s).is_ok());
        assert!(group_dm_hook(&entry(&m, &m, "add", &add), &s).is_err());
    }

    #[test]
    fn only_mailbox_and_group_dm_evict() {
        for s in SPECS {
            assert_eq!(
                s.evict,
                matches!(s.name, "mailbox" | "group_dm"),
                "{}",
                s.name
            );
        }
    }

    #[test]
    fn mailbox_ack_purge_rows_evict_like_other_entries() {
        use crate::{merge, Doc, Policy};
        use std::collections::BTreeMap;
        let owner = key43();
        let s: Scope = ("freecord.v2".into(), owner.clone(), "mailbox".into(), "main".into());
        let p = Policy {
            v: 1,
            epoch: 1,
            write: vec!["*".into()],
            deny: vec![],
            carry: vec![],
            boxes: BTreeMap::new(),
            sig: "p".into(),
        };
        let cap = SPECS.iter().find(|x| x.name == "mailbox").unwrap().rows;
        let mk = |id: &str, op: &str, t: u64, sig: &str| Entry {
            who: owner.clone(),
            id: id.into(),
            op: op.into(),
            t,
            rev: 1,
            data: "{}".into(),
            auth: vec![],
            policy: "p".into(),
            sig: sig.into(),
        };
        let mut rows = vec![mk("a1", "ack", 1, "s0001"), mk("p1", "purge", 2, "s0002")];
        for i in 0..cap - 2 {
            rows.push(mk(&format!("m{i:04}"), "msg", 10 + i as u64, &format!("m{i:04}")));
        }
        let d = Doc { p: p.clone(), rows };
        let incoming = Doc {
            p,
            rows: vec![
                mk("new1", "msg", 9998, "s9998"),
                mk("new2", "msg", 9999, "s9999"),
            ],
        };
        let merged = merge(d, incoming, &s).unwrap();
        assert_eq!(merged.rows.len(), cap);
        assert!(merged.rows.iter().any(|r| r.id == "new2"));
        assert!(merged.rows.iter().all(|r| r.id != "a1" && r.id != "p1"));
    }

    #[test]
    fn read_state_and_preferences() {
        let s = user();
        assert!(read_state_hook(&entry(&key43(), "general", "mark", r#"{"channel":"general","at":5}"#), &s).is_ok());
        assert!(read_state_hook(&entry(&key43(), "general", "mark", r#"{"channel":"bad id","at":5}"#), &s).is_err());
        assert!(prefs_hook(&entry(&key43(), "prefs", "set", r#"{"theme":"dark","locale":"vi","notifications":3,"accessibility":1}"#), &s).is_ok());
        assert!(prefs_hook(&entry(&key43(), "prefs", "set", r#"{"theme":"neon","locale":"vi","notifications":3,"accessibility":1}"#), &s).is_err());
        assert!(prefs_hook(&entry(&key43(), "prefs", "set", r#"{"theme":"dark","locale":"","notifications":3,"accessibility":1}"#), &s).is_err());
        assert!(prefs_hook(&entry(&key43(), "prefs", "set", r#"{"theme":"dark","locale":"vi","extra":1}"#), &s).is_err());
    }
}
