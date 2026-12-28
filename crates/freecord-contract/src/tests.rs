//! Algebra tests for the post-validation merge and wire summaries.
//! Live authorization and cryptographic verification are exercised separately
//! by test/contract.mjs against freenet-core's WebAssembly runtime.
use super::*;

fn channel() -> Scope {
    (
        "freecord.v2".into(),
        "K".repeat(43),
        "chat".into(),
        "general".into(),
    )
}
fn entry(name: &str, rev: u64, sig: &str) -> Doc {
    let p = Policy {
        v: 1,
        epoch: 1,
        write: vec!["*".into()],
        deny: vec![],
        carry: vec![],
        boxes: BTreeMap::new(),
        sig: "p".into(),
    };
    let item = Entry {
        who: "a".into(),
        id: name.into(),
        op: "post".into(),
        t: 1,
        rev,
        data: "hello".into(),
        auth: vec![],
        policy: p.sig.clone(),
        sig: sig.into(),
    };
    Doc {
        p,
        rows: vec![item],
    }
}
fn combine(a: Doc, b: Doc) -> Doc {
    merge(a, b, &channel()).unwrap()
}
#[test]
fn updates_converge_within_policy() {
    let rows = [
        entry("one", 1, "a"),
        entry("two", 2, "b"),
        entry("one", 2, "c"),
        entry("one", 2, "d"),
    ];
    for a in &rows {
        assert_eq!(a, &combine(a.clone(), a.clone()));
        for b in &rows {
            assert_eq!(combine(a.clone(), b.clone()), combine(b.clone(), a.clone()));
            for c in &rows {
                assert_eq!(
                    combine(combine(a.clone(), b.clone()), c.clone()),
                    combine(a.clone(), combine(b.clone(), c.clone()))
                );
            }
        }
    }
}
#[test]
fn revocation_only_keeps_authorized_history() {
    let old = combine(entry("post", 1, "old"), entry("other", 2, "unapproved"));
    let mut acl = old.clone();
    acl.rows.clear();
    acl.p.v = 2;
    acl.p.sig = "p2".into();
    acl.p.carry = vec!["old".into()];
    let approved = combine(old.clone(), acl.clone());
    assert_eq!(approved, combine(acl, old));
    assert_eq!(approved.rows.len(), 1);
    let stale = entry("post", 999, "stale");
    assert_eq!(approved, combine(approved.clone(), stale));
}
#[test]
fn history_does_not_evict_configuration() {
    let mut d = entry("first", 1, "initial");
    for i in 1..550 {
        d.rows
            .push(entry(&format!("m{i}"), i, "message").rows.remove(0));
    }
    let merged = combine(d, entry("next", 999, "later"));
    assert_eq!(merged.rows.len(), 551);
    assert!(merged.rows.iter().any(|r| r.id == "first"));
    assert!(scope(&bytes(&channel()).unwrap()).is_ok());
    let mut invalid = channel();
    invalid.2 = "guild".into();
    assert!(scope(&bytes(&invalid).unwrap()).is_err());
}
#[test]
fn summaries_send_only_missing_entries() {
    let first = entry("first", 1, "initial");
    let next = combine(first.clone(), entry("next", 2, "second"));
    let params = || Parameters::from(bytes(&channel()).unwrap());
    let state = |d: &Doc| State::from(bytes(d).unwrap());
    let summary = Freecord::summarize_state(params(), state(&first)).unwrap();
    let delta = Freecord::get_state_delta(params(), state(&next), summary).unwrap();
    let missing: Doc = parse(delta.as_ref()).unwrap();
    assert_eq!(missing.rows.len(), 1);
    assert_eq!(combine(first, missing), next);
    let summary = Freecord::summarize_state(params(), state(&next)).unwrap();
    let empty = Freecord::get_state_delta(params(), state(&next), summary).unwrap();
    assert!(empty.as_ref().is_empty());
}
#[test]
fn oversized_and_unknown_documents_fail_closed() {
    let huge = vec![0; MAX_STATE + 1];
    assert!(parse::<Doc>(&huge).is_err());
    let mut d = entry("a", 1, "z");
    d.rows.resize(max_rows("chat") + 1, d.rows[0].clone());
    let mut seen = 0;
    for row in &mut d.rows {
        row.id = seen.to_string();
        seen += 1;
    }
    assert!(merge(d, entry("one", 2, "sig"), &channel()).is_err());
    assert_eq!(max_rows("bogus"), 0);
}
