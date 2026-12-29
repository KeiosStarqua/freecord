//! Unit tests: signature binding (field order + `["discover", body]` wrap),
//! field validation, no-rollback per-owner merge, closed tombstones, the 512
//! entry cap with deterministic ordering, and the contract entry points with
//! real Ed25519 signatures.
use super::*;
use ed25519_compact::{KeyPair, Seed};

fn pair(n: u8) -> (KeyPair, String) {
    let kp = KeyPair::from_seed(Seed::new([n; 32]));
    let key = B64.encode(*kp.pk);
    (kp, key)
}
/// Distinct keypair per counter (for the cap test, which needs >255 owners).
fn pair_n(n: u32) -> (KeyPair, String) {
    let mut s = [0u8; 32];
    s[..4].copy_from_slice(&n.to_be_bytes());
    let kp = KeyPair::from_seed(Seed::new(s));
    let key = B64.encode(*kp.pk);
    (kp, key)
}
fn body(owner: &str, updated: u64) -> Body {
    Body {
        v: 1,
        owner: owner.to_string(),
        updated,
        name: "Gaming Hub".into(),
        description: "A place to play".into(),
        category: "gaming".into(),
        tags: vec!["fps".into(), "casual".into()],
        language: "en".into(),
        members: 42,
        open: true,
        invite: "FC2.abcdefgh".into(),
    }
}
fn entry(b: Body, sig: String) -> Entry {
    Entry {
        v: b.v,
        owner: b.owner,
        updated: b.updated,
        name: b.name,
        description: b.description,
        category: b.category,
        tags: b.tags,
        language: b.language,
        members: b.members,
        open: b.open,
        invite: b.invite,
        sig,
    }
}
fn signed(kp: &KeyPair, b: Body) -> Entry {
    let sig = B64.encode(*kp.sk.sign(serde_json::to_vec(&("discover", &b)).unwrap(), None));
    entry(b, sig)
}
fn params() -> Parameters<'static> {
    Parameters::from(serde_json::to_vec(&["freecord.discover.v1", "main"]).unwrap())
}
fn state(d: &Doc) -> State<'static> {
    State::from(serde_json::to_vec(d).unwrap())
}
fn doc(entries: Vec<Entry>) -> Doc {
    Doc { entries }
}
fn run(cur: &Doc, ups: &[Entry]) -> ResultOf<Doc> {
    let data = vec![UpdateData::State(State::from(
        serde_json::to_vec(&doc(ups.to_vec())).unwrap(),
    ))];
    let out = Discover::update_state(params(), state(cur), data)?;
    let s = out.unwrap_valid();
    serde_json::from_slice(s.as_ref()).map_err(|_| ContractError::InvalidState)
}

#[test]
fn signed_body_text_matches_client_order() {
    // The JS client signs JSON.stringify(["discover", body]); serde must emit the
    // exact same text, in field order, or signatures break across the wire.
    let owner = "A".repeat(43);
    let b = body(&owner, 123);
    let got = String::from_utf8(serde_json::to_vec(&("discover", &b)).unwrap()).unwrap();
    assert_eq!(
        got,
        format!(
            r#"["discover",{{"v":1,"owner":"{owner}","updated":123,"name":"Gaming Hub","description":"A place to play","category":"gaming","tags":["fps","casual"],"language":"en","members":42,"open":true,"invite":"FC2.abcdefgh"}}]"#
        )
    );
}

#[test]
fn accepts_valid_entry_and_rejects_forgery() {
    let (kp, key) = pair(1);
    let (other, _) = pair(2);
    let ok = signed(&kp, body(&key, 10));
    assert!(ok.check().is_ok());
    // signed by a different key than `owner` claims
    assert!(signed(&other, body(&key, 10)).check().is_err());
    // tampered body keeps the old signature
    let mut t = ok.clone();
    t.name = "Hacked".into();
    assert!(t.check().is_err());
    // tampered sig
    let mut t = ok.clone();
    t.sig = "x".repeat(86);
    assert!(t.check().is_err());
}

#[test]
fn rejects_malformed_fields() {
    let (kp, key) = pair(1);
    let bad = |f: fn(&mut Body)| {
        let mut b = body(&key, 10);
        f(&mut b);
        signed(&kp, b).check().is_err()
    };
    assert!(bad(|b| b.v = 2));
    assert!(bad(|b| b.updated = 0));
    assert!(bad(|b| b.updated = MAX_COUNTER + 1));
    assert!(bad(|b| b.owner = "short".into()));
    assert!(bad(|b| b.name = "   ".into())); // open + blank name
    assert!(bad(|b| b.name = "x".repeat(73)));
    assert!(bad(|b| b.name = "bad\nname".into()));
    assert!(bad(|b| b.description = "x".repeat(281)));
    assert!(bad(|b| b.description = "bad\tdesc".into()));
    assert!(bad(|b| b.category = "news".into()));
    assert!(bad(|b| b.tags = vec!["UPPER".into()]));
    assert!(bad(|b| b.tags = vec!["a".repeat(33)]));
    assert!(bad(|b| b.tags = (0..11).map(|_| "t".into()).collect()));
    assert!(bad(|b| b.language = "E".into()));
    assert!(bad(|b| b.language = "a".into()));
    assert!(bad(|b| b.language = "englishxx".into()));
    assert!(bad(|b| b.members = MAX_MEMBERS + 1));
    assert!(bad(|b| b.invite = "bad-code".into())); // no FC2. prefix
    assert!(bad(|b| b.invite = "FC2.".into())); // empty remainder
    assert!(bad(|b| b.invite = "FC2.".to_owned() + &"a".repeat(2049)));
    assert!(bad(|b| b.invite = "FC2.has spaces".into()));
    // closed: non-empty invite is invalid; empty name is allowed
    let mut c = body(&key, 10);
    c.open = false;
    c.name = String::new();
    c.invite = "FC2.abcdefgh".into();
    assert!(signed(&kp, c).check().is_err());
    let mut c = body(&key, 10);
    c.open = false;
    c.name = String::new();
    c.invite = String::new();
    assert!(signed(&kp, c).check().is_ok());
}

#[test]
fn newer_replaces_older_and_older_cannot_roll_back() {
    let (kp, key) = pair(1);
    let (old, new) = (signed(&kp, body(&key, 5)), signed(&kp, body(&key, 9)));
    let out = run(&doc(vec![]), &[old.clone(), new.clone()]).unwrap();
    assert_eq!(out.entries, vec![new.clone()]);
    let out = run(&doc(vec![new.clone()]), &[old.clone()]).unwrap();
    assert_eq!(out.entries, vec![new]);
}

#[test]
fn closed_tombstone_beats_older_open() {
    let (kp, key) = pair(1);
    let mut closed_body = body(&key, 11);
    closed_body.open = false;
    closed_body.name = String::new();
    closed_body.invite = String::new();
    let (open, closed) = (signed(&kp, body(&key, 10)), signed(&kp, closed_body));
    // newer tombstone wins over older open
    let out = run(&doc(vec![open.clone()]), &[closed.clone()]).unwrap();
    assert_eq!(out.entries, vec![closed.clone()]);
    // older open cannot resurrect a newer tombstone
    let out = run(&doc(vec![closed.clone()]), &[open]).unwrap();
    assert_eq!(out.entries, vec![closed]);
}

#[test]
fn equal_updated_breaks_by_sig_deterministically() {
    let (kp, key) = pair(1);
    let mut b = body(&key, 9);
    b.name = "Another".into();
    let (a, b) = (signed(&kp, body(&key, 9)), signed(&kp, b));
    let ab = run(&doc(vec![]), &[a.clone(), b.clone()]).unwrap().entries;
    let ba = run(&doc(vec![]), &[b.clone(), a.clone()]).unwrap().entries;
    assert_eq!(ab, ba);
    assert_eq!(ab.len(), 1);
}

#[test]
fn cap_keeps_512_newest_and_sorts_by_owner() {
    // 513 distinct owners: entry with the lowest updated must be evicted, the
    // rest stored sorted ascending by owner.
    let entries: Vec<Entry> = (0..513u32)
        .map(|i| {
          // Seed 1..=513: an all-zero seed is rejected by ed25519-compact.
          let (kp, key) = pair_n(i + 1);
            let mut b = body(&key, i as u64 + 1);
            b.open = false;
            b.name = String::new();
            b.invite = String::new();
            signed(&kp, b)
        })
        .collect();
    let out = run(&doc(vec![]), &entries).unwrap();
    assert_eq!(out.entries.len(), MAX_ENTRIES);
    assert!(out.entries.windows(2).all(|w| w[0].owner <= w[1].owner));
    assert!(out.entries.iter().all(|e| e.updated >= 2)); // updated=1 evicted
}

#[test]
fn wrong_params_rejected() {
    let (kp, key) = pair(1);
    let e = signed(&kp, body(&key, 10));
    let d = doc(vec![e]);
    let bad = |p: Parameters<'static>| Discover::validate_state(p, state(&d), RelatedContracts::default());
    assert!(matches!(
        bad(Parameters::from(serde_json::to_vec(&["freecord.v2", "main"]).unwrap())).unwrap(),
        ValidateResult::Invalid
    ));
    assert!(matches!(
        bad(Parameters::from(serde_json::to_vec(&["freecord.discover.v1", "other"]).unwrap())).unwrap(),
        ValidateResult::Invalid
    ));
    assert!(matches!(
        Discover::validate_state(
            Parameters::from(serde_json::to_vec(&"freecord.discover.v1").unwrap()),
            state(&d),
            RelatedContracts::default()
        )
        .unwrap(),
        ValidateResult::Invalid
    ));
}

#[test]
fn validate_state_and_summary_roundtrip() {
    let (kp, key) = pair(1);
    let a = signed(&kp, body(&key, 4));
    let d = doc(vec![a.clone()]);
    assert!(matches!(
        Discover::validate_state(params(), state(&d), RelatedContracts::default()).unwrap(),
        ValidateResult::Valid
    ));
    // duplicate owner in one state is invalid
    let mut dup = body(&key, 5);
    dup.name = "Two".into();
    let dd = doc(vec![a.clone(), signed(&kp, dup)]);
    assert!(matches!(
        Discover::validate_state(params(), state(&dd), RelatedContracts::default()).unwrap(),
        ValidateResult::Invalid
    ));

    let sum = Discover::summarize_state(params(), state(&d)).unwrap();
    // peer already up to date -> empty delta
    let delta = Discover::get_state_delta(params(), state(&d), sum.clone()).unwrap();
    assert!(delta.as_ref().is_empty());
    // peer behind -> full state
    let newer = signed(&kp, body(&key, 8));
    let dn = doc(vec![newer]);
    let delta = Discover::get_state_delta(params(), state(&dn), sum).unwrap();
    assert_eq!(serde_json::from_slice::<Doc>(delta.as_ref()).unwrap(), dn);
    // garbage summary -> full state, never an error
    let delta = Discover::get_state_delta(params(), state(&d), StateSummary::from(b"zz".to_vec())).unwrap();
    assert_eq!(serde_json::from_slice::<Doc>(delta.as_ref()).unwrap(), d);
}
