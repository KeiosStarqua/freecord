//! Kinds for the apps domain (v0.7-v0.9): applications/bots, calendar,
//! subscriptions/marketplace/entitlements, and embedded activities. Free-first:
//! credits are non-monetary points and there is no payment processing anywhere.
use crate::{id, require, Entry, ResultOf, Scope};
use freenet_stdlib::prelude::ContractError;
use serde::Deserialize;

use super::Spec;

/// A JSON object with no fields, used as the tombstone payload for destructive
/// ops (revoke, cancel, unlist, delist, remove).
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Empty {}

fn parse_data<T: serde::de::DeserializeOwned>(e: &Entry) -> ResultOf<T> {
    serde_json::from_str(&e.data).map_err(|_| ContractError::InvalidUpdate)
}

/// Display text: non-empty, bounded, no control characters.
fn text(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && !s.chars().any(|c| c.is_control())
}

/// A 43-char url-safe base64 (no padding) ed25519 public key, like the scope
/// owner key.
fn pubkey(s: &str) -> bool {
    s.len() == 43 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// An https-only URL with no userinfo, fragment or whitespace (no redirect to
/// non-TLS, no `user@host`, no `#fragment`, no embedded whitespace tricks).
fn https_url(s: &str) -> bool {
    s.len() <= 512
        && s.starts_with("https://")
        && !s.bytes().any(|b| b.is_ascii_whitespace())
        && !s.contains('@')
        && !s.contains('#')
}

/// Sane absolute timestamp bound, matching the entry timestamp cap in lib.rs.
fn ts(v: u64) -> bool {
    v <= 8_640_000_000_000_000
}

// --- applications: user-owned app registration (scope owner is the app owner) ---

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)] // public/perms are schema-only (validated by type + presence)
struct Application {
    name: String,
    description: String,
    public: bool,
    perms: u64,
    #[serde(default)]
    redirects: Vec<String>,
    #[serde(default)]
    scopes: Vec<String>,
}

fn applications(e: &Entry, _s: &Scope) -> ResultOf<()> {
    if e.op == "revoke" {
        let _: Empty = parse_data(e)?;
        return Ok(());
    }
    let a: Application = parse_data(e)?;
    require(text(&a.name, 64))?;
    require(text(&a.description, 1024))?;
    require(a.redirects.len() <= 5)?;
    require(a.redirects.iter().all(|r| https_url(r)))?;
    require(a.scopes.len() <= 32)?;
    require(a.scopes.iter().all(|s| id(s)))?;
    // `verified` is intentionally absent: deny_unknown_fields rejects it, so an
    // app can never self-assert verification.
    Ok(())
}

// --- bots: community-owned bot identity bound to an application ---

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)] // perms is schema-only
struct BotGrant {
    app: String,
    key: String,
    name: String,
    #[serde(default)]
    avatar: String,
    perms: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BotRotate {
    key: String,
}

fn bots(e: &Entry, _s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "grant" => {
            let b: BotGrant = parse_data(e)?;
            require(id(&b.app))?;
            require(pubkey(&b.key))?;
            require(text(&b.name, 64))?;
            require(b.avatar.is_empty() || id(&b.avatar))?;
            Ok(())
        }
        "rotate" => {
            let b: BotRotate = parse_data(e)?;
            require(pubkey(&b.key))
        }
        "revoke" => {
            let _: Empty = parse_data(e)?;
            Ok(())
        }
        _ => require(false),
    }
}

// --- app_directory: public registry; anyone may list, only the owner verifies ---

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)] // public/perms are schema-only
struct Directory {
    name: String,
    description: String,
    public: bool,
    perms: u64,
    #[serde(default)]
    scopes: Vec<String>,
    #[serde(default)]
    verified: bool,
}

fn app_directory(e: &Entry, s: &Scope) -> ResultOf<()> {
    if e.op == "unlist" {
        let _: Empty = parse_data(e)?;
        return Ok(());
    }
    let d: Directory = parse_data(e)?;
    require(text(&d.name, 64))?;
    require(text(&d.description, 1024))?;
    require(d.scopes.len() <= 32)?;
    require(d.scopes.iter().all(|x| id(x)))?;
    // Only the directory owner may assert `verified`.
    require(!d.verified || e.who == s.1)?;
    Ok(())
}

// --- calendar: recurring events posted by members ---

fn freq(s: &str) -> bool {
    matches!(s, "daily" | "weekly" | "monthly")
}
fn day(s: &str) -> bool {
    matches!(s, "mo" | "tu" | "we" | "th" | "fr" | "sa" | "su")
}
fn tz(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'+' | b'-' | b'_'))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Recurrence {
    freq: String,
    #[serde(default)]
    interval: u64,
    #[serde(default)]
    byday: Vec<String>,
    #[serde(default)]
    until: Option<u64>,
    #[serde(default)]
    count: Option<u64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Event {
    title: String,
    start: u64,
    #[serde(default)]
    recurrence: Option<Recurrence>,
    #[serde(default)]
    reminders: Vec<u64>,
    #[serde(default)]
    timezone: String,
    #[serde(default)]
    location: String,
    #[serde(default)]
    voice: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Exception {
    occurrence: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Rsvp {
    status: String,
    #[serde(default)]
    guests: u64,
}

fn calendar(e: &Entry, _s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "event" => {
            let ev: Event = parse_data(e)?;
            require(text(&ev.title, 128))?;
            require(ts(ev.start))?;
            require(ev.reminders.len() <= 5)?;
            require(ev.reminders.iter().all(|&r| r <= 31_536_000))?;
            require(tz(&ev.timezone))?;
            require(!ev.location.is_empty() || !ev.voice.is_empty())?;
            require(ev.location.len() <= 256)?;
            require(ev.voice.is_empty() || id(&ev.voice))?;
            if let Some(rc) = &ev.recurrence {
                require(freq(&rc.freq))?;
                require(rc.interval <= 1000)?; // 0 means default 1
                require(rc.byday.len() <= 7)?;
                require(rc.byday.iter().all(|d| day(d)))?;
                if rc.freq == "daily" {
                    require(rc.byday.is_empty())?;
                }
                // Structured recurrence only: exactly one of `until` or `count`.
                require(rc.until.is_none() != rc.count.is_none())?;
                if let Some(u) = rc.until {
                    require(ts(u))?;
                }
                if let Some(c) = rc.count {
                    require((1..=1000).contains(&c))?;
                }
            }
            Ok(())
        }
        "cancel" => {
            let _: Empty = parse_data(e)?;
            Ok(())
        }
        "exception" => {
            let x: Exception = parse_data(e)?;
            require(ts(x.occurrence))
        }
        "rsvp" => {
            let r: Rsvp = parse_data(e)?;
            require(matches!(r.status.as_str(), "going" | "maybe" | "declined"))?;
            require(r.guests <= 1000)
        }
        _ => require(false),
    }
}

// --- subscriptions: community-owned tiers granted to users ---

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Tier {
    name: String,
    #[serde(default)]
    perks: Vec<String>,
    #[serde(default)]
    price_hint: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Grant {
    tier: String,
    #[serde(default)]
    expires: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Expire {
    expires: u64,
}

fn subscriptions(e: &Entry, _s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "tier" => {
            let t: Tier = parse_data(e)?;
            require(text(&t.name, 64))?;
            require(t.perks.len() <= 32)?;
            require(t.perks.iter().all(|p| id(p)))?;
            // Display text only; no payment semantics live in the contract.
            require(t.price_hint.len() <= 256)?;
            Ok(())
        }
        "grant" => {
            require(pubkey(&e.id))?; // entry id is the granted user's key
            let g: Grant = parse_data(e)?;
            require(id(&g.tier))?;
            require(g.expires == 0 || ts(g.expires))?;
            Ok(())
        }
        "expire" => {
            require(pubkey(&e.id))?;
            let x: Expire = parse_data(e)?;
            require(ts(x.expires))?;
            Ok(())
        }
        "revoke" => {
            require(pubkey(&e.id))?;
            let _: Empty = parse_data(e)?;
            Ok(())
        }
        _ => require(false),
    }
}

// --- marketplace: community-owned item catalog; credits are non-monetary ---

fn item_kind(s: &str) -> bool {
    matches!(
        s,
        "emoji" | "sticker" | "sound" | "avatar_decoration" | "profile_effect" | "theme"
    )
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Item {
    kind: String,
    name: String,
    creator: String,
    blob: String,
    price_credits: u64,
}

fn marketplace(e: &Entry, _s: &Scope) -> ResultOf<()> {
    if e.op == "delist" {
        let _: Empty = parse_data(e)?;
        return Ok(());
    }
    let it: Item = parse_data(e)?;
    require(item_kind(&it.kind))?;
    require(text(&it.name, 64))?;
    require(id(&it.creator))?;
    require(id(&it.blob))?;
    // Non-monetary points; 0 = free. Cap to keep numbers sane, not to charge.
    require(it.price_credits <= 1_000_000_000)?;
    Ok(())
}

// --- entitlements: grants of items/tier perks; owner grants, users equip ---

fn ent_kind(s: &str) -> bool {
    matches!(s, "item" | "tier")
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EntGrant {
    user: String,
    item: String,
    kind: String,
    #[serde(default)]
    expires: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EntEquip {
    item: String,
    kind: String,
}

fn entitlements(e: &Entry, s: &Scope) -> ResultOf<()> {
    match e.op.as_str() {
        "grant" => {
            require(e.who == s.1)?; // owner only
            let g: EntGrant = parse_data(e)?;
            require(pubkey(&g.user))?;
            require(id(&g.item))?;
            require(ent_kind(&g.kind))?;
            require(g.expires == 0 || ts(g.expires))?;
            // entry id encodes user(43 chars) + item so grants don't collide.
            require(e.id == format!("{}{}", g.user, g.item))?;
            Ok(())
        }
        "revoke" => {
            require(e.who == s.1)?; // owner only
            let _: Empty = parse_data(e)?;
            require(e.id.len() > 43 && e.id.len() <= 43 + 128)?;
            Ok(())
        }
        "equip" => {
            // Any user (open_auth) equips an item; ownership is checked against
            // grant rows in the model layer, which the hook cannot see.
            let q: EntEquip = parse_data(e)?;
            require(id(&q.item))?;
            require(ent_kind(&q.kind))?;
            require(e.id == q.item)?;
            Ok(())
        }
        _ => require(false),
    }
}

// --- activities_app: embedded activity manifests ---

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)] // perms is schema-only
struct Activity {
    name: String,
    content: String,
    max_players: u64,
    perms: u64,
}

fn activities_app(e: &Entry, _s: &Scope) -> ResultOf<()> {
    if e.op == "remove" {
        let _: Empty = parse_data(e)?;
        return Ok(());
    }
    let a: Activity = parse_data(e)?;
    require(text(&a.name, 64))?;
    // Blob id or an https-only origin.
    require(id(&a.content) || https_url(&a.content))?;
    require((1..=1000).contains(&a.max_players))?;
    Ok(())
}

// Row caps: every kind is its own contract instance (its own 6 MB budget), so
// caps are sized so rows*data_max stays ~2 MB or less per instance.
pub const SPECS: &[Spec] = &[
    // User-owned: the scope owner key IS the app owner's key, so owner_only.
    Spec {
        name: "applications",
        rows: 64,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["register", "update", "revoke"],
        fixed_id: None,
        data_max: 4096,
        hook: Some(applications),
    },
    // Community-owned bot identities; only the community owner grants/rotates.
    Spec {
        name: "bots",
        rows: 64,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["grant", "revoke", "rotate"],
        fixed_id: None,
        data_max: 2048,
        hook: Some(bots),
    },
    // Open registry: any app owner may list (open_auth, no membership cert);
    // verification is gated on the scope owner inside the hook.
    Spec {
        name: "app_directory",
        rows: 512,
        global: true,
        owner_only: false,
        open_auth: true,
        evict: false,
        ops: &["list", "unlist"],
        fixed_id: None,
        data_max: 2048,
        hook: Some(app_directory),
    },
    // Members create recurring events and rsvp; auth via membership cert.
    Spec {
        name: "calendar",
        rows: 512,
        global: false,
        owner_only: false,
        open_auth: false,
        evict: false,
        ops: &["event", "cancel", "exception", "rsvp"],
        fixed_id: None,
        data_max: 4096,
        hook: Some(calendar),
    },
    // Community-owned tiers; owner_only.
    Spec {
        name: "subscriptions",
        rows: 256,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["tier", "grant", "revoke", "expire"],
        fixed_id: None,
        data_max: 2048,
        hook: Some(subscriptions),
    },
    // Community-owned catalog; owner_only.
    Spec {
        name: "marketplace",
        rows: 256,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["list", "update", "delist"],
        fixed_id: None,
        data_max: 4096,
        hook: Some(marketplace),
    },
    // Owner grants/revokes; users equip. open_auth lets users write `equip`
    // without a membership cert; grant/revoke are owner-gated in the hook.
    Spec {
        name: "entitlements",
        rows: 1024,
        global: true,
        owner_only: false,
        open_auth: true,
        evict: false,
        ops: &["grant", "revoke", "equip"],
        fixed_id: None,
        data_max: 2048,
        hook: Some(entitlements),
    },
    // Community-owned embedded activity manifests; owner_only.
    Spec {
        name: "activities_app",
        rows: 128,
        global: true,
        owner_only: true,
        open_auth: false,
        evict: false,
        ops: &["register", "update", "remove"],
        fixed_id: None,
        data_max: 4096,
        hook: Some(activities_app),
    },
];

#[cfg(test)]
mod tests {
    use crate::{Entry, Scope};

    fn owner() -> String {
        "K".repeat(43)
    }
    fn sc(kind: &str) -> Scope {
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
        for s in super::SPECS {
            assert!(s.rows > 0, "{}", s.name);
            assert!(!s.ops.is_empty(), "{}", s.name);
            assert!(s.data_max <= 100000, "{}", s.name);
            assert!(s.name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'), "{}", s.name);
            assert!(!(s.owner_only && s.open_auth), "{}", s.name);
        }
    }

    #[test]
    fn applications_accept_and_reject() {
        let s = sc("applications");
        let ok = r#"{"name":"App","description":"d","public":true,"perms":3,"redirects":["https://a.example/cb"],"scopes":["read"]}"#;
        assert!(super::applications(&e(&owner(), "a1", "register", ok), &s).is_ok());
        // `verified` must not be settable by the app.
        let bad = r#"{"name":"A","description":"d","public":true,"perms":0,"verified":true}"#;
        assert!(super::applications(&e(&owner(), "a1", "update", bad), &s).is_err());
        let http = r#"{"name":"A","description":"d","public":true,"perms":0,"redirects":["http://a.example"]}"#;
        assert!(super::applications(&e(&owner(), "a1", "register", http), &s).is_err());
        let userinfo = r#"{"name":"A","description":"d","public":true,"perms":0,"redirects":["https://u@a.example"]}"#;
        assert!(super::applications(&e(&owner(), "a1", "register", userinfo), &s).is_err());
        let list = ["\"https://a.example\""; 6].join(",");
        let many = format!(r#"{{"name":"A","description":"d","public":true,"perms":0,"redirects":[{list}] }}"#);
        assert!(super::applications(&e(&owner(), "a1", "register", &many), &s).is_err());
    }

    #[test]
    fn bots_accept_and_reject() {
        let s = sc("bots");
        let key = owner();
        let ok = format!(r#"{{"app":"app1","key":"{}","name":"B","avatar":"av","perms":7}}"#, key);
        assert!(super::bots(&e(&owner(), "bot1", "grant", &ok), &s).is_ok());
        let badkey = r#"{"key":"short"}"#;
        assert!(super::bots(&e(&owner(), "bot1", "rotate", badkey), &s).is_err());
        let badapp = format!(r#"{{"app":"bad app!","key":"{}","name":"B","perms":0}}"#, key);
        assert!(super::bots(&e(&owner(), "bot1", "grant", &badapp), &s).is_err());
        assert!(super::bots(&e(&owner(), "bot1", "revoke", "{}"), &s).is_ok());
        assert!(super::bots(&e(&owner(), "bot1", "revoke", r#"{"x":1}"#), &s).is_err());
    }

    #[test]
    fn app_directory_verified_owner_only() {
        let s = sc("app_directory");
        let ok = r#"{"name":"App","description":"d","public":true,"perms":0,"scopes":["read"]}"#;
        assert!(super::app_directory(&e(&"A".repeat(43), "app1", "list", ok), &s).is_ok());
        let v = r#"{"name":"App","description":"d","public":true,"perms":0,"verified":true}"#;
        assert!(super::app_directory(&e(&"A".repeat(43), "app1", "list", v), &s).is_err());
        assert!(super::app_directory(&e(&owner(), "app1", "list", v), &s).is_ok());
    }

    #[test]
    fn calendar_accept_and_reject() {
        let s = sc("calendar");
        let ok = r#"{"title":"T","start":1000,"timezone":"UTC","location":"Somewhere","recurrence":{"freq":"weekly","interval":1,"byday":["mo"],"count":5},"reminders":[600]}"#;
        assert!(super::calendar(&e(&owner(), "ev1", "event", ok), &s).is_ok());
        let badfreq = r#"{"title":"T","start":1,"timezone":"UTC","location":"X","recurrence":{"freq":"yearly","count":1}}"#;
        assert!(super::calendar(&e(&owner(), "ev1", "event", badfreq), &s).is_err());
        let both = r#"{"title":"T","start":1,"timezone":"UTC","location":"X","recurrence":{"freq":"daily","until":2,"count":1}}"#;
        assert!(super::calendar(&e(&owner(), "ev1", "event", both), &s).is_err());
        let bigcount = r#"{"title":"T","start":1,"timezone":"UTC","location":"X","recurrence":{"freq":"daily","count":1001}}"#;
        assert!(super::calendar(&e(&owner(), "ev1", "event", bigcount), &s).is_err());
        let manyrem = r#"{"title":"T","start":1,"timezone":"UTC","location":"X","reminders":[1,2,3,4,5,6]}"#;
        assert!(super::calendar(&e(&owner(), "ev1", "event", manyrem), &s).is_err());
        let noloc = r#"{"title":"T","start":1,"timezone":"UTC"}"#;
        assert!(super::calendar(&e(&owner(), "ev1", "event", noloc), &s).is_err());
        assert!(super::calendar(&e(&owner(), "ev1", "rsvp", r#"{"status":"wat"}"#), &s).is_err());
        assert!(super::calendar(&e(&owner(), "ev1", "rsvp", r#"{"status":"going"}"#), &s).is_ok());
    }

    #[test]
    fn subscriptions_accept_and_reject() {
        let s = sc("subscriptions");
        let tier = r#"{"name":"Gold","perks":["perk1"],"price_hint":"display only"}"#;
        assert!(super::subscriptions(&e(&owner(), "gold", "tier", tier), &s).is_ok());
        let grant = r#"{"tier":"gold"}"#;
        assert!(super::subscriptions(&e(&owner(), &owner(), "grant", grant), &s).is_ok());
        let badtier = r#"{"tier":"gold bad"}"#;
        assert!(super::subscriptions(&e(&owner(), &owner(), "grant", badtier), &s).is_err());
        let badid = "not_a_key";
        assert!(super::subscriptions(&e(&owner(), badid, "revoke", "{}"), &s).is_err());
        assert!(super::subscriptions(&e(&owner(), &owner(), "expire", r#"{"expires":9_999_999_999_999_999_999}"#), &s).is_err());
    }

    #[test]
    fn marketplace_accept_and_reject() {
        let s = sc("marketplace");
        let ok = r#"{"kind":"sticker","name":"S","creator":"c1","blob":"b1","price_credits":0}"#;
        assert!(super::marketplace(&e(&owner(), "i1", "list", ok), &s).is_ok());
        let badkind = r#"{"kind":"nft","name":"S","creator":"c1","blob":"b1","price_credits":0}"#;
        assert!(super::marketplace(&e(&owner(), "i1", "list", badkind), &s).is_err());
        let bigprice = r#"{"kind":"emoji","name":"S","creator":"c1","blob":"b1","price_credits":100000000000}"#;
        assert!(super::marketplace(&e(&owner(), "i1", "list", bigprice), &s).is_err());
        assert!(super::marketplace(&e(&owner(), "i1", "delist", "{}"), &s).is_ok());
    }

    #[test]
    fn entitlements_owner_gate_and_equip() {
        let s = sc("entitlements");
        let user = "U".repeat(43);
        let gid = format!("{}{}", user, "item1");
        let grant = format!(r#"{{"user":"{}","item":"item1","kind":"item"}}"#, user);
        assert!(super::entitlements(&e(&owner(), &gid, "grant", &grant), &s).is_ok());
        // Non-owner may not grant.
        assert!(super::entitlements(&e(&user, &gid, "grant", &grant), &s).is_err());
        // Non-owner may equip.
        assert!(super::entitlements(&e(&user, "item1", "equip", r#"{"item":"item1","kind":"item"}"#), &s).is_ok());
        assert!(super::entitlements(&e(&user, "item1", "equip", r#"{"item":"item1","kind":"nope"}"#), &s).is_err());
        assert!(super::entitlements(&e(&owner(), &gid, "revoke", "{}"), &s).is_ok());
    }

    #[test]
    fn activities_app_accept_and_reject() {
        let s = sc("activities_app");
        let ok = r#"{"name":"Chess","content":"https://chess.example","max_players":2,"perms":0}"#;
        assert!(super::activities_app(&e(&owner(), "act1", "register", ok), &s).is_ok());
        let blob = r#"{"name":"Chess","content":"blob_1","max_players":2,"perms":0}"#;
        assert!(super::activities_app(&e(&owner(), "act1", "register", blob), &s).is_ok());
        let badcontent = r#"{"name":"Chess","content":"ftp://chess.example","max_players":2,"perms":0}"#;
        assert!(super::activities_app(&e(&owner(), "act1", "register", badcontent), &s).is_err());
        let zero = r#"{"name":"Chess","content":"blob_1","max_players":0,"perms":0}"#;
        assert!(super::activities_app(&e(&owner(), "act1", "register", zero), &s).is_err());
    }
}
