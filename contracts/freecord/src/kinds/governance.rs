//! Kinds for the governance domain: permissions, invites, automod, appeals,
//! onboarding, discovery, directory and case_log. All `data` is untrusted and
//! validated fail-closed with strict typed serde structs.
use super::Spec;
use crate::{id, parse, require, Entry, ResultOf, Scope};
use freenet_stdlib::prelude::ContractError;
use serde::Deserialize;

fn str_ok(s: &str, min: usize, max: usize) -> bool {
    s.len() >= min && s.len() <= max
}
fn key_ok(s: &str) -> bool {
    s.len() == 43 && id(s)
}
fn slug_ok(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}
fn lang_ok(l: &str) -> bool {
    (2..=8).contains(&l.len()) && l.bytes().all(|b| b.is_ascii_lowercase())
}
fn domain_ok(d: &str) -> bool {
    !d.is_empty()
        && d.len() <= 253
        && d.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
}

/// Permission bitset: a JSON number within JS-safe range or a hex string
/// (optional `0x` prefix, up to 16 hex digits = 64 bits).
#[derive(Deserialize)]
#[serde(untagged)]
enum Perms {
    Num(u64),
    Hex(String),
}
fn perms_ok(p: &Perms) -> bool {
    match p {
        Perms::Num(n) => *n <= (1u64 << 53),
        Perms::Hex(s) => {
            let h = s
                .strip_prefix("0x")
                .or_else(|| s.strip_prefix("0X"))
                .unwrap_or(s);
            !h.is_empty() && h.len() <= 16 && h.bytes().all(|b| b.is_ascii_hexdigit())
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RoleDef {
    name: String,
    perms: Perms,
    position: u32,
    color: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Assign {
    member: String,
    roles: Vec<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Override {
    channel: String,
    allow: Perms,
    deny: Perms,
    inherit: Option<String>,
}
fn permissions_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "role" => {
            let r: RoleDef = parse(e.data.as_bytes())?;
            require(str_ok(&r.name, 1, 64) && perms_ok(&r.perms) && r.position <= 1_000_000)?;
            require(r.color.as_deref().is_none_or(|c| str_ok(c, 1, 16)))?;
        }
        "assign" => {
            let a: Assign = parse(e.data.as_bytes())?;
            require(key_ok(&a.member) && a.roles.len() <= 32 && a.roles.iter().all(|r| id(r)))?;
        }
        "override" => {
            let o: Override = parse(e.data.as_bytes())?;
            require(id(&o.channel) && perms_ok(&o.allow) && perms_ok(&o.deny))?;
            require(o.inherit.as_deref().is_none_or(id))?;
        }
        "delete" => require(e.data.is_empty())?,
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Invite {
    creator: String,
    expires_at: u64,
    max_uses: u32,
    uses: u32,
    revoked: bool,
    vanity: Option<String>,
}
fn invites_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "create" => {
            let i: Invite = parse(e.data.as_bytes())?;
            require(key_ok(&i.creator))?;
            // 0 = never expires, otherwise a sane unix-seconds timestamp.
            require(i.expires_at <= 8_640_000_000_000_000)?;
            require(i.max_uses <= 1_000_000 && i.uses <= i.max_uses)?;
            require(i.vanity.as_deref().is_none_or(slug_ok))?;
            // revocation is a separate `revoke` op; `create` never mints a revoked invite.
            require(!i.revoked)?;
            // shortcut: `uses` is owner-attested — only the owner may write this
            // kind, so no non-owner can raise max_uses or reset the counter; the
            // owner is trusted to increment uses honestly as admissions happen.
        }
        "revoke" => require(e.data.is_empty())?,
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AutomodPolicy {
    // Literal keyword rules (never regex): exact substring matches.
    keywords: Vec<String>,
    mention_spam: u32,
    links: String,
    link_domains: Vec<String>,
    raid_window: u32,
    raid_joins: u32,
    action: String,
    timeout_seconds: u32,
    exempt_roles: Vec<String>,
    exempt_channels: Vec<String>,
}
fn automod_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let p: AutomodPolicy = parse(e.data.as_bytes())?;
    require(p.keywords.len() <= 128 && p.keywords.iter().all(|k| str_ok(k, 1, 64)))?;
    require(p.mention_spam <= 1000)?;
    require(p.links == "allow" || p.links == "deny")?;
    require(p.link_domains.len() <= 32 && p.link_domains.iter().all(|d| domain_ok(d)))?;
    require(p.raid_window <= 86_400 && p.raid_joins <= 10_000)?;
    require(matches!(p.action.as_str(), "hide" | "timeout" | "quarantine"))?;
    require(p.timeout_seconds <= 86_400)?;
    require(p.exempt_roles.len() <= 32 && p.exempt_roles.iter().all(|r| id(r)))?;
    require(p.exempt_channels.len() <= 32 && p.exempt_channels.iter().all(|c| id(c)))?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Appeal {
    case: String,
    reason: String,
    status: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Decision {
    reason: String,
    status: String,
}
fn appeals_hook(e: &Entry, s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "appeal" => {
            let a: Appeal = parse(e.data.as_bytes())?;
            require(id(&a.case) && str_ok(&a.reason, 1, 2000) && a.status == "open")?;
        }
        "decision" => {
            require(e.who == s.1)?;
            let d: Decision = parse(e.data.as_bytes())?;
            require(str_ok(&d.reason, 1, 2000))?;
            require(d.status == "accepted" || d.status == "rejected")?;
        }
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct QuestionOption {
    label: String,
    roles: Vec<String>,
    channels: Vec<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Question {
    text: String,
    options: Vec<QuestionOption>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Onboarding {
    welcome: String,
    rules: String,
    questions: Vec<Question>,
    default_channels: Vec<String>,
    default_roles: Vec<String>,
}
fn onboarding_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let o: Onboarding = parse(e.data.as_bytes())?;
    require(str_ok(&o.welcome, 1, 4000) && str_ok(&o.rules, 1, 4000))?;
    require(o.questions.len() <= 16)?;
    for q in &o.questions {
        require(str_ok(&q.text, 1, 256) && q.options.len() <= 16)?;
        for opt in &q.options {
            require(str_ok(&opt.label, 1, 64))?;
            require(opt.roles.len() <= 16 && opt.roles.iter().all(|r| id(r)))?;
            require(opt.channels.len() <= 16 && opt.channels.iter().all(|c| id(c)))?;
        }
    }
    require(o.default_channels.len() <= 64 && o.default_channels.iter().all(|c| id(c)))?;
    require(o.default_roles.len() <= 64 && o.default_roles.iter().all(|r| id(r)))?;
    Ok(())
}

const CATEGORIES: &[&str] = &[
    "gaming", "music", "art", "tech", "social", "education", "sports", "news", "other",
];
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Discovery {
    name: String,
    description: String,
    category: String,
    language: String,
    tags: Vec<String>,
    member_hint: u64,
}
fn discovery_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: Discovery = parse(e.data.as_bytes())?;
    require(str_ok(&d.name, 1, 64) && str_ok(&d.description, 1, 1000))?;
    require(CATEGORIES.contains(&d.category.as_str()))?;
    require(d.language.is_empty() || lang_ok(&d.language))?;
    require(d.tags.len() <= 10 && d.tags.iter().all(|t| str_ok(t, 1, 32) && slug_ok(t)))?;
    require(d.member_hint <= 100_000_000)?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DirectoryAdd {
    key: String,
}
fn directory_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "add" => {
            require(slug_ok(&e.id))?;
            let d: DirectoryAdd = parse(e.data.as_bytes())?;
            // contract-key hash: a 43-char base64url key or a plain hex hash.
            require(
                key_ok(&d.key)
                    || (!d.key.is_empty()
                        && d.key.len() <= 128
                        && d.key.bytes().all(|b| b.is_ascii_hexdigit())),
            )?;
        }
        "remove" => require(slug_ok(&e.id) && e.data.is_empty())?,
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Case {
    case: String,
    target: String,
    actor: String,
    action: String,
    reason: String,
}
fn case_log_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let c: Case = parse(e.data.as_bytes())?;
    require(id(&c.case) && c.case == e.id)?;
    require(key_ok(&c.target))?;
    require(key_ok(&c.actor) && c.actor == e.who)?;
    require(matches!(c.action.as_str(), "kick" | "quarantine" | "bulk_delete"))?;
    require(str_ok(&c.reason, 1, 64))?;
    Ok(())
}

pub const SPECS: &[Spec] = &[
    Spec {
        name: "permissions",
        rows: 256, // 256*8192 ~ 2.0MB, roles+assignments+overrides fit comfortably
        global: true,
        owner_only: true, // only the owner defines roles and memberships
        ops: &["role", "assign", "override", "delete"],
        data_max: 8192,
        hook: Some(permissions_hook),
        ..Spec::BASE
    },
    Spec {
        name: "invites",
        rows: 512, // 512*2048 ~ 1.0MB
        global: true,
        owner_only: true, // invites are community state; only the owner mints/revokes
        ops: &["create", "revoke"],
        data_max: 2048,
        hook: Some(invites_hook),
        ..Spec::BASE
    },
    Spec {
        name: "automod",
        rows: 1, // singleton policy; 1*16384 = 16KB
        global: true,
        owner_only: true, // moderation policy is owner-controlled
        ops: &["policy"],
        fixed_id: Some("policy"),
        data_max: 16384,
        hook: Some(automod_hook),
        ..Spec::BASE
    },
    Spec {
        name: "appeals",
        rows: 256, // 256*4096 ~ 1.0MB
        global: true,
        owner_only: false, // members appeal; the hook pins `decision` to the owner
        ops: &["appeal", "decision"],
        data_max: 4096,
        hook: Some(appeals_hook),
        ..Spec::BASE
    },
    Spec {
        name: "onboarding",
        rows: 1, // singleton config; 1*16384 = 16KB
        global: true,
        owner_only: true, // onboarding flow is owner-defined
        ops: &["config"],
        fixed_id: Some("config"),
        data_max: 16384,
        hook: Some(onboarding_hook),
        ..Spec::BASE
    },
    Spec {
        name: "discovery",
        rows: 1, // singleton directory entry; 1*4096 = 4KB
        global: true,
        owner_only: true, // the community owner curates its own public listing
        ops: &["entry"],
        fixed_id: Some("entry"),
        data_max: 4096,
        hook: Some(discovery_hook),
        ..Spec::BASE
    },
    Spec {
        name: "directory",
        rows: 1024, // 1024*1024 ~ 1.0MB of listing pointers
        global: true,
        owner_only: false, // communities self-register their pointer
        open_auth: true, // no membership cert; policy write/deny still gate writes
        ops: &["add", "remove"],
        data_max: 1024,
        hook: Some(directory_hook),
        ..Spec::BASE
    },
    Spec {
        name: "case_log",
        rows: 512, // 512*2048 ~ 1.0MB of moderation cases
        global: true,
        owner_only: true, // append-only moderation ledger, owner-attested
        ops: &["case"],
        data_max: 2048,
        hook: Some(case_log_hook),
        ..Spec::BASE
    },
];

#[cfg(test)]
mod tests {
    use super::super::Hook;
    use super::*;

    fn key() -> String {
        "K".repeat(43)
    }
    fn entry(id: &str, op: &str, data: String) -> Entry {
        Entry {
            who: key(),
            id: id.into(),
            op: op.into(),
            t: 1,
            rev: 1,
            data,
            auth: vec![],
            policy: "p".into(),
            sig: "s".into(),
        }
    }
    fn scope() -> Scope {
        ("freecord.v2".into(), key(), "permissions".into(), "main".into())
    }
    fn run(hook: Hook, id: &str, op: &str, data: serde_json::Value) -> bool {
        hook(&entry(id, op, data.to_string()), &scope()).is_ok()
    }
    fn run_raw(hook: Hook, id: &str, op: &str, data: &str) -> bool {
        hook(&entry(id, op, data.into()), &scope()).is_ok()
    }

    #[test]
    fn specs_are_coherent() {
        let mut seen = std::collections::BTreeSet::new();
        for s in SPECS {
            assert!(seen.insert(s.name), "duplicate kind {}", s.name);
            assert!(s.rows > 0 && !s.name.is_empty() && !s.ops.is_empty(), "{}", s.name);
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
    fn permissions_role() {
        let h = permissions_hook;
        assert!(run(h, "admin", "role", serde_json::json!({"name":"Admin","perms":1,"position":0})));
        assert!(run(h, "admin", "role", serde_json::json!({"name":"Admin","perms":"0xdeadbeef","position":1})));
        // oversized name
        assert!(!run(h, "admin", "role", serde_json::json!({"name":"x".repeat(65),"perms":1,"position":0})));
        // unknown field
        assert!(!run(h, "admin", "role", serde_json::json!({"name":"A","perms":1,"position":0,"nope":1})));
        // perms number out of range (> 2^53)
        assert!(!run(h, "admin", "role", serde_json::json!({"name":"A","perms":9007199254740993u64,"position":0})));
        // bad hex
        assert!(!run(h, "admin", "role", serde_json::json!({"name":"A","perms":"0xzz","position":0})));
        // position out of range
        assert!(!run(h, "admin", "role", serde_json::json!({"name":"A","perms":1,"position":1000001})));
    }

    #[test]
    fn permissions_assign_override_delete() {
        let h = permissions_hook;
        let member = key();
        assert!(run(h, "m", "assign", serde_json::json!({"member": member, "roles":["admin","mod"]})));
        // bad member key (not 43 chars)
        assert!(!run(h, "m", "assign", serde_json::json!({"member":"short","roles":[]})));
        // too many roles
        let roles: Vec<String> = (0..33).map(|i| format!("r{i}")).collect();
        assert!(!run(h, "m", "assign", serde_json::json!({"member": member, "roles": roles})));
        assert!(run(h, "c", "override", serde_json::json!({"channel":"general","allow":1,"deny":0})));
        // bad channel id (space)
        assert!(!run(h, "c", "override", serde_json::json!({"channel":"bad id","allow":1,"deny":0})));
        // delete must be empty data
        assert!(run_raw(h, "x", "delete", ""));
        assert!(!run(h, "x", "delete", serde_json::json!({"a":1})));
    }

    #[test]
    fn invites() {
        let h = invites_hook;
        let creator = key();
        let ok = serde_json::json!({"creator": creator, "expires_at": 0, "max_uses": 10, "uses": 3, "revoked": false});
        assert!(run(h, "code1", "create", ok.clone()));
        // uses > max_uses
        let mut over = ok.clone();
        over["uses"] = serde_json::json!(11);
        assert!(!run(h, "code1", "create", over));
        // bad creator key
        let mut badc = ok.clone();
        badc["creator"] = serde_json::json!("short");
        assert!(!run(h, "code1", "create", badc));
        // max_uses out of range
        let mut badm = ok.clone();
        badm["max_uses"] = serde_json::json!(1000001);
        assert!(!run(h, "code1", "create", badm));
        // unknown field
        let mut badf = ok.clone();
        badf["extra"] = serde_json::json!(1);
        assert!(!run(h, "code1", "create", badf));
        // vanity slug with uppercase is invalid
        let mut badv = ok.clone();
        badv["vanity"] = serde_json::json!("BadSlug");
        assert!(!run(h, "code1", "create", badv));
        // revoke
        assert!(run_raw(h, "code1", "revoke", ""));
        assert!(!run(h, "code1", "revoke", serde_json::json!({"revoked":true})));
    }

    #[test]
    fn automod() {
        let h = automod_hook;
        let ok = serde_json::json!({
            "keywords":["spam","scam"],
            "mention_spam":10,
            "links":"deny",
            "link_domains":[],
            "raid_window":60,
            "raid_joins":5,
            "action":"hide",
            "timeout_seconds":60,
            "exempt_roles":["mod"],
            "exempt_channels":["lounge"]
        });
        assert!(run(h, "policy", "policy", ok.clone()));
        // bad action enum
        let mut bada = ok.clone();
        bada["action"] = serde_json::json!("ban");
        assert!(!run(h, "policy", "policy", bada));
        // bad links enum
        let mut badl = ok.clone();
        badl["links"] = serde_json::json!("maybe");
        assert!(!run(h, "policy", "policy", badl));
        // mention_spam out of range
        let mut badm = ok.clone();
        badm["mention_spam"] = serde_json::json!(1001);
        assert!(!run(h, "policy", "policy", badm));
        // link domain that looks like a URL is rejected
        let mut badu = ok.clone();
        badu["link_domains"] = serde_json::json!(["https://evil.com"]);
        assert!(!run(h, "policy", "policy", badu));
        // too many keywords
        let kws: Vec<String> = (0..129).map(|i| format!("k{i}")).collect();
        let mut badk = ok.clone();
        badk["keywords"] = serde_json::json!(kws);
        assert!(!run(h, "policy", "policy", badk));
    }

    #[test]
    fn appeals() {
        let h = appeals_hook;
        let appeal = serde_json::json!({"case":"case-1","reason":"unfair","status":"open"});
        assert!(run(h, "a1", "appeal", appeal.clone()));
        // bad status on appeal
        let mut bads = appeal.clone();
        bads["status"] = serde_json::json!("accepted");
        assert!(!run(h, "a1", "appeal", bads));
        // bad case id
        let mut badc = appeal.clone();
        badc["case"] = serde_json::json!("bad case!");
        assert!(!run(h, "a1", "appeal", badc));
        // decision is owner-only: who == scope owner, so it passes
        assert!(run(h, "a1", "decision", serde_json::json!({"reason":"reviewed","status":"accepted"})));
        assert!(run(h, "a1", "decision", serde_json::json!({"reason":"reviewed","status":"rejected"})));
        // decision with status "open" rejected
        assert!(!run(h, "a1", "decision", serde_json::json!({"reason":"x","status":"open"})));
    }

    #[test]
    fn appeals_decision_rejects_non_owner() {
        // who != owner => decision must fail even though the payload is valid
        let mut e = entry("a1", "decision", serde_json::json!({"reason":"x","status":"accepted"}).to_string());
        e.who = "L".repeat(43);
        assert!(appeals_hook(&e, &scope()).is_err());
    }

    #[test]
    fn onboarding() {
        let h = onboarding_hook;
        let ok = serde_json::json!({
            "welcome":"Welcome!",
            "rules":"Be nice.",
            "questions":[{"text":"Pick a role","options":[{"label":"Gamer","roles":["gamer"],"channels":["gaming"]}]}],
            "default_channels":["general"],
            "default_roles":["member"]
        });
        assert!(run(h, "config", "config", ok.clone()));
        // too many questions
        let qs: Vec<serde_json::Value> = (0..17)
            .map(|i| serde_json::json!({"text": format!("q{i}"), "options": []}))
            .collect();
        let mut bad = ok.clone();
        bad["questions"] = serde_json::json!(qs);
        assert!(!run(h, "config", "config", bad));
        // bad role id in option
        let mut badr = ok.clone();
        badr["questions"][0]["options"][0]["roles"] = serde_json::json!(["bad id"]);
        assert!(!run(h, "config", "config", badr));
    }

    #[test]
    fn discovery() {
        let h = discovery_hook;
        let ok = serde_json::json!({
            "name":"Freecord","description":"A community","category":"social",
            "language":"en","tags":["chat"],"member_hint":42
        });
        assert!(run(h, "entry", "entry", ok.clone()));
        // bad category (not in whitelist)
        let mut badc = ok.clone();
        badc["category"] = serde_json::json!("shopping");
        assert!(!run(h, "entry", "entry", badc));
        // bad language (uppercase / too long)
        let mut badl = ok.clone();
        badl["language"] = serde_json::json!("EN");
        assert!(!run(h, "entry", "entry", badl));
        // too many tags
        let tags: Vec<String> = (0..11).map(|i| format!("t{i}")).collect();
        let mut badt = ok.clone();
        badt["tags"] = serde_json::json!(tags);
        assert!(!run(h, "entry", "entry", badt));
        // member_hint out of range
        let mut badm = ok.clone();
        badm["member_hint"] = serde_json::json!(100000001);
        assert!(!run(h, "entry", "entry", badm));
    }

    #[test]
    fn directory() {
        let h = directory_hook;
        let key = key();
        assert!(run(h, "my-slug", "add", serde_json::json!({"key": key})));
        assert!(run(h, "my-slug", "add", serde_json::json!({"key":"deadbeef"})));
        // bad slug (uppercase)
        assert!(!run(h, "BadSlug", "add", serde_json::json!({"key": key})));
        // bad key (contains non-hex, non-key chars)
        assert!(!run(h, "my-slug", "add", serde_json::json!({"key":"not a key!!"})));
        // remove must be empty data
        assert!(run_raw(h, "my-slug", "remove", ""));
        assert!(!run(h, "my-slug", "remove", serde_json::json!({"key": key})));
    }

    #[test]
    fn case_log() {
        let h = case_log_hook;
        let target = "L".repeat(43);
        let ok = serde_json::json!({
            "case":"case-1","target":target,"actor":key(),"action":"kick","reason":"spam"
        });
        assert!(run(h, "case-1", "case", ok.clone()));
        // case id mismatch with entry id
        let mut badc = ok.clone();
        badc["case"] = serde_json::json!("other");
        assert!(!run(h, "case-1", "case", badc));
        // bad action enum
        let mut bada = ok.clone();
        bada["action"] = serde_json::json!("delete");
        assert!(!run(h, "case-1", "case", bada));
        // bad target key
        let mut badt = ok.clone();
        badt["target"] = serde_json::json!("short");
        assert!(!run(h, "case-1", "case", badt));
        // actor must equal writer
        let mut badactor = ok.clone();
        badactor["actor"] = serde_json::json!("L".repeat(43));
        assert!(!run(h, "case-1", "case", badactor));
    }
}
