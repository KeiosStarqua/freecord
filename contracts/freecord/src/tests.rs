//! Algebra tests for the post-validation merge and wire summaries, plus a
//! full-path authorization test for the generic `ext` kind (real signatures).
//! Live authorization and cryptographic verification are exercised separately
//! by tests/contract.ts against freenet-core's WebAssembly runtime.
use super::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_compact::{KeyPair, Seed};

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
    for (seen, row) in d.rows.iter_mut().enumerate() {
        row.id = seen.to_string();
    }
    assert!(merge(d.clone(), entry("one", 2, "sig"), &channel()).is_err());
    let mut s = channel();
    s.2 = "dm".into();
    s.3 = "main".into();
    assert!(merge(d, entry("one", 2, "sig"), &s).is_err());
    assert_eq!(max_rows("bogus"), 0);
}

// --- eviction for mailbox / group_dm (evict = true) ---

fn evict_scope(kind: &str) -> Scope {
    let ch = if kind == "mailbox" { "main" } else { "group1" };
    ("freecord.v2".into(), "K".repeat(43), kind.into(), ch.into())
}
fn plain_policy() -> Policy {
    Policy {
        v: 1,
        epoch: 1,
        write: vec!["*".into()],
        deny: vec![],
        carry: vec![],
        boxes: BTreeMap::new(),
        sig: "p".into(),
    }
}
fn row(who: &str, id: &str, op: &str, t: u64, rev: u64, sig: &str) -> Entry {
    Entry {
        who: who.into(),
        id: id.into(),
        op: op.into(),
        t,
        rev,
        data: "{}".into(),
        auth: vec![],
        policy: "p".into(),
        sig: sig.into(),
    }
}
fn doc(rows: Vec<Entry>) -> Doc {
    Doc {
        p: plain_policy(),
        rows,
    }
}

#[test]
fn evict_kinds_drop_oldest_at_cap() {
    for kind in ["mailbox", "group_dm"] {
        let s = evict_scope(kind);
        let cap = max_rows(kind);
        let mut rows: Vec<Entry> = (0..cap)
            .map(|i| row("a", &format!("m{i}"), "msg", i as u64, 1, &format!("s{i:04}")))
            .collect();
        // Same timestamp ties break by signature: "szzz" beats "s000".
        rows[0].t = cap as u64;
        rows[0].sig = "szzz".into();
        let full = doc(rows);
        let extra = doc(vec![
            row("a", "m-new-old-t", "msg", 0, 1, "s0000"),
            row("a", "m-new", "msg", cap as u64 + 1, 1, "s0001"),
        ]);
        let merged = merge(full.clone(), extra.clone(), &s).unwrap();
        assert_eq!(merged.rows.len(), cap, "{kind}");
        assert!(merged.rows.iter().any(|r| r.id == "m0"), "{kind}: tie kept");
        assert!(merged.rows.iter().any(|r| r.id == "m-new"), "{kind}");
        assert!(!merged.rows.iter().any(|r| r.id == "m1"), "{kind}: oldest dropped");
        assert_eq!(merged, merge(extra, full, &s).unwrap(), "{kind}: commutative");
    }
}

#[test]
fn evict_merge_is_commutative_associative_idempotent() {
    let s = evict_scope("mailbox");
    let cap = max_rows("mailbox");
    let mk = |start: usize, count: usize| -> Doc {
        doc((start..start + count)
            .map(|i| row(&format!("u{}", i % 7), &format!("m{i}"), "msg", i as u64, 1, &format!("s{i:04}")))
            .collect())
    };
    let a = mk(0, cap);
    let b = mk(cap - 4, cap);
    let c = mk(0, cap + 10);
    let ab = merge(a.clone(), b.clone(), &s).unwrap();
    assert_eq!(ab.rows.len(), cap);
    assert_eq!(ab, merge(b.clone(), a.clone(), &s).unwrap());
    assert_eq!(ab, merge(ab.clone(), ab.clone(), &s).unwrap());
    assert_eq!(
        merge(merge(a.clone(), b.clone(), &s).unwrap(), c.clone(), &s).unwrap(),
        merge(a, merge(b, c, &s).unwrap(), &s).unwrap()
    );
    // An older row re-applied changes nothing.
    let stale = doc(vec![row("a", "stale", "msg", 0, 1, "s0000")]);
    assert_eq!(ab, merge(ab.clone(), stale.clone(), &s).unwrap());
    assert_eq!(ab, merge(stale, ab.clone(), &s).unwrap());
}

#[test]
fn non_owner_spam_evicts_only_oldest_rows() {
    let s = evict_scope("mailbox");
    let owner = s.1.clone();
    let attacker = "B".repeat(43);
    let cap = max_rows("mailbox");
    let owner_rows = vec![
        row(&owner, "owner-old", "ack", 10, 1, "s010"),
        row(&owner, "owner-new", "msg", 1000, 1, "s1000"),
    ];
    let spam: Vec<Entry> = (0..cap + 50)
        .map(|i| row(&attacker, &format!("spam{i:04}"), "msg", 1, 1, &format!("s{i:04}")))
        .collect();
    // Older spam fills the box past cap but both owner rows survive.
    let merged = merge(doc(owner_rows.clone()), doc(spam), &s).unwrap();
    assert_eq!(merged.rows.len(), cap);
    assert!(merged.rows.iter().any(|r| r.id == "owner-old"));
    assert!(merged.rows.iter().any(|r| r.id == "owner-new"));
    assert!(!merged.rows.iter().any(|r| r.id == "spam0000"));
    // Newer spam pushes the oldest rows out, including owner rows.
    let newer: Vec<Entry> = (0..cap)
        .map(|i| row(&attacker, &format!("newspam{i:04}"), "msg", 2000, 1, &format!("s{i:04}")))
        .collect();
    let flooded = merge(merged, doc(newer), &s).unwrap();
    assert_eq!(flooded.rows.len(), cap);
    assert!(!flooded.rows.iter().any(|r| r.who == owner));
    assert!(flooded.rows.iter().all(|r| r.who == attacker));
}

// --- full-path extension authorization (real ed25519 signatures) ---

fn kp(seed: u8) -> KeyPair {
    KeyPair::from_seed(Seed::new([seed; 32]))
}
fn key_str(k: &KeyPair) -> String {
    B64.encode(&k.pk[..])
}
fn sign<T: Serialize>(k: &KeyPair, obj: &T) -> String {
    let msg = bytes(obj).unwrap();
    B64.encode(k.sk.sign(msg, None).as_ref())
}
fn ext_scope(owner: &str) -> Scope {
    ("freecord.v2".into(), owner.into(), "ext".into(), "main".into())
}
fn signed_policy(owner: &KeyPair, s: &Scope) -> Policy {
    let mut p = Policy {
        v: 1,
        epoch: 1,
        write: vec!["*".into()],
        deny: vec![],
        carry: vec![],
        boxes: BTreeMap::new(),
        sig: String::new(),
    };
    let sig = sign(
        owner,
        &("policy", s, p.v, p.epoch, &p.write, &p.deny, &p.carry, &p.boxes),
    );
    p.sig = sig;
    p
}
fn signed_member_entry(
    owner: &KeyPair,
    member: &KeyPair,
    s: &Scope,
    p: &Policy,
    data: &str,
) -> Entry {
    let member_key = key_str(member);
    let admit = sign(owner, &("admit", &s.1, &member_key));
    let join = sign(member, &("join", &s.1, &member_key));
    let auth = vec![member_key.clone(), admit, join];
    let mut e = Entry {
        who: member_key,
        id: "e1".into(),
        op: "set".into(),
        t: 1,
        rev: 1,
        data: data.into(),
        auth,
        policy: p.sig.clone(),
        sig: String::new(),
    };
    let sig = sign(
        member,
        &("entry", s, &e.policy, &e.who, &e.id, &e.op, e.t, e.rev, &e.data, &e.auth),
    );
    e.sig = sig;
    e
}

#[test]
fn ext_member_write_full_path() {
    let owner = kp(1);
    let member = kp(2);
    let s = ext_scope(&key_str(&owner));
    let p = signed_policy(&owner, &s);
    let e = signed_member_entry(
        &owner,
        &member,
        &s,
        &p,
        r#"{"t":"freecord.poll.v1","s":1,"p":{"q":"x"}}"#,
    );
    let keep = BTreeSet::new();
    let mut certs = BTreeSet::new();
    assert!(e.check(&s, &p, &keep, &mut certs).is_ok());
}

#[test]
fn ext_non_member_rejected() {
    let owner = kp(3);
    let member = kp(4);
    let owner_key = key_str(&owner);
    let member_key = key_str(&member);
    let s = ext_scope(&owner_key);
    let p = signed_policy(&owner, &s);
    // A member writes with an empty auth set (no membership certificate). The
    // entry signature is valid; the cert check is what rejects it.
    let mut e = Entry {
        who: member_key.clone(),
        id: "e1".into(),
        op: "set".into(),
        t: 1,
        rev: 1,
        data: r#"{"t":"freecord.poll.v1","s":1,"p":{}}"#.into(),
        auth: vec![],
        policy: p.sig.clone(),
        sig: String::new(),
    };
    let sig = sign(
        &member,
        &("entry", &s, &e.policy, &e.who, &e.id, &e.op, e.t, e.rev, &e.data, &e.auth),
    );
    e.sig = sig;
    let keep = BTreeSet::new();
    let mut certs = BTreeSet::new();
    assert!(e.check(&s, &p, &keep, &mut certs).is_err());
}

#[test]
fn ext_bad_signature_rejected() {
    let owner = kp(5);
    let member = kp(6);
    let s = ext_scope(&key_str(&owner));
    let p = signed_policy(&owner, &s);
    let e = signed_member_entry(
        &owner,
        &member,
        &s,
        &p,
        r#"{"t":"freecord.poll.v1","s":1,"p":{"q":"x"}}"#,
    );
    // Tamper with the payload after signing: the hook still passes, but the
    // entry signature no longer matches.
    let mut tampered = e;
    tampered.data = r#"{"t":"freecord.poll.v1","s":1,"p":{"q":"y"}}"#.into();
    let keep = BTreeSet::new();
    let mut certs = BTreeSet::new();
    assert!(tampered.check(&s, &p, &keep, &mut certs).is_err());
}

#[test]
fn ext_edit_rev_wins_like_other_kinds() {
    let s = ext_scope(&"K".repeat(43));
    let mk = |id: &str, rev: u64, sig: &str, data: &str| {
        let p = Policy {
            v: 1,
            epoch: 1,
            write: vec!["*".into()],
            deny: vec![],
            carry: vec![],
            boxes: BTreeMap::new(),
            sig: "p".into(),
        };
        Doc {
            p,
            rows: vec![Entry {
                who: "a".into(),
                id: id.into(),
                op: "set".into(),
                t: 1,
                rev,
                data: data.into(),
                auth: vec![],
                policy: "p".into(),
                sig: sig.into(),
            }],
        }
    };
    let old = mk("e1", 1, "s1", r#"{"t":"a.b.v1","s":1,"p":{}}"#);
    let edit = mk("e1", 2, "s2", r#"{"t":"a.b.v1","s":1,"p":{}}"#);
    let m = merge(old.clone(), edit.clone(), &s).unwrap();
    assert_eq!(m.rows.len(), 1);
    assert_eq!(m.rows[0].rev, 2);
    assert_eq!(m.rows[0].sig, "s2");
    // a lower-rev tombstone (delete op) does not beat a higher-rev edit: rev rules
    let del = mk("e1", 1, "s0", "{}");
    let m2 = merge(edit.clone(), del, &s).unwrap();
    assert_eq!(m2.rows[0].rev, 2);
}

// --- v3 delegated page policy + FreeJournal operation signatures ---

fn channel_root(owner: &str, channel: &str) -> Scope {
    ("freecord.v2".into(), owner.into(), "chat".into(), channel.into())
}
fn v3_scope(owner: &str, kind: &str, slot: &str) -> Scope {
    ("freecord.v2".into(), owner.into(), kind.into(), slot.into())
}
fn root_policy(owner: &KeyPair, root: &Scope) -> Policy {
    signed_policy(owner, root)
}
fn member_auth(owner: &KeyPair, member: &KeyPair, owner_key: &str) -> Vec<String> {
    let member_key = key_str(member);
    let admit = sign(owner, &("admit", owner_key, &member_key));
    let join = sign(member, &("join", owner_key, &member_key));
    vec![member_key, admit, join]
}
fn op_entry(
    root: &Scope,
    member: &KeyPair,
    s: &Scope,
    p: &Policy,
    auth: Vec<String>,
    id: &str,
    op: &str,
    data: &str,
) -> Entry {
    let mut e = Entry {
        who: key_str(member),
        id: id.into(),
        op: op.into(),
        t: 1,
        rev: 1,
        data: data.into(),
        auth,
        policy: p.sig.clone(),
        sig: String::new(),
    };
    let channel = page_channel(s).unwrap();
    let sig = sign(
        member,
        &("op", &root.1, channel, &e.policy, &e.who, &e.id, &e.op, e.t, e.rev, &e.data, &e.auth),
    );
    e.sig = sig;
    e
}

#[test]
fn v3_slot_validation_is_canonical() {
    let owner = "K".repeat(43);
    let ok = v3_scope(&owner, "chat", "v3p-42-general");
    assert!(scope(&bytes(&ok).unwrap()).is_ok());
    let ok_j = v3_scope(&owner, "journal", "v3j-0-general");
    assert!(scope(&bytes(&ok_j).unwrap()).is_ok());
    for bad in ["v3p-01-general", "v3p--1-general", "v3p-1", "v3p-18446744073709551616-general"] {
        let s = v3_scope(&owner, "chat", bad);
        assert!(scope(&bytes(&s).unwrap()).is_err(), "{bad}");
    }
    // v3p slots only exist for chat, v3j only for journal.
    let wrong = v3_scope(&owner, "journal", "v3p-0-general");
    assert!(scope(&bytes(&wrong).unwrap()).is_err());
}

#[test]
fn member_can_provision_v3_page_with_owner_root_policy() {
    let owner = kp(11);
    let member = kp(12);
    let owner_key = key_str(&owner);
    let root = channel_root(&owner_key, "general");
    let p = root_policy(&owner, &root);
    // Member constructs page state with the owner-signed root policy snapshot.
    let page = v3_scope(&owner_key, "chat", "v3p-0-general");
    let d = Doc { p: p.clone(), rows: vec![] };
    assert!(d.check(&page).is_ok(), "delegated root policy valid on page");
    // Another channel cannot reuse a policy signed for a different channel root.
    let other = v3_scope(&owner_key, "chat", "v3p-0-other");
    assert!(Doc { p: p.clone(), rows: vec![] }.check(&other).is_err());
    // Journal segment also accepts root-delegated policy.
    let j = v3_scope(&owner_key, "journal", "v3j-0-general");
    assert!(Doc { p: p.clone(), rows: vec![] }.check(&j).is_ok());
    // Forged page policy signed by the member is refused.
    let fake = signed_policy(&member, &root);
    assert!(Doc { p: fake, rows: vec![] }.check(&page).is_err());
}

#[test]
fn op_signature_is_valid_on_page_and_journal_only_for_members() {
    let owner = kp(21);
    let member = kp(22);
    let owner_key = key_str(&owner);
    let root = channel_root(&owner_key, "general");
    let p = root_policy(&owner, &root);
    let auth = member_auth(&owner, &member, &owner_key);
    let page = v3_scope(&owner_key, "chat", "v3p-3-general");
    let e = op_entry(&root, &member, &page, &p, auth.clone(), "m1", "post", "{\"k\":\"post\",\"c\":\"general\",\"text\":\"hi\"}");
    let keep = BTreeSet::new();
    let mut certs = BTreeSet::new();
    assert!(e.check(&page, &p, &keep, &mut certs).is_ok());
    // Same signed operation is valid in the channel journal.
    let j = v3_scope(&owner_key, "journal", "v3j-0-general");
    let mut certs = BTreeSet::new();
    let env = r#"{"op":"post","id":"m1","data":"sealed"}"#;
    let je = op_entry(&root, &member, &j, &p, auth.clone(), "op1", "op", env);
    assert!(je.check(&j, &p, &keep, &mut certs).is_ok());
    // Journal refuses old page-scope signatures.
    let mut old = Entry { who: key_str(&member), id: "op2".into(), op: "op".into(), t: 1, rev: 1, data: env.into(), auth, policy: p.sig.clone(), sig: String::new() };
    old.sig = sign(&member, &("entry", &j, &old.policy, &old.who, &old.id, &old.op, old.t, old.rev, &old.data, &old.auth));
    let mut certs = BTreeSet::new();
    assert!(old.check(&j, &p, &keep, &mut certs).is_err());
    // Unauthorized signer without membership cert is rejected.
    let stranger = kp(23);
    let forged = op_entry(&root, &stranger, &page, &p, vec![], "m2", "post", "{}");
    let mut certs = BTreeSet::new();
    assert!(forged.check(&page, &p, &keep, &mut certs).is_err());
}

#[test]
fn hundred_writer_merge_is_order_independent_and_bounded() {
    let s = channel();
    let base = Doc {
        p: Policy {
            v: 1,
            epoch: 1,
            write: vec!["*".into()],
            deny: vec![],
            carry: vec![],
            boxes: BTreeMap::new(),
            sig: "p".into(),
        },
        rows: vec![],
    };
    let docs: Vec<Doc> = (0..100)
        .map(|i| Doc {
            p: base.p.clone(),
            rows: vec![Entry {
                who: format!("w{i:042}"),
                id: format!("m{i}"),
                op: "post".into(),
                t: i as u64,
                rev: 1,
                data: format!("{{\"k\":\"post\",\"c\":\"general\",\"text\":\"m{i}\"}}"),
                auth: vec![],
                policy: "p".into(),
                sig: format!("s{i:04}"),
            }],
        })
        .collect();
    let mut merged = base.clone();
    for d in &docs {
        merged = merge(merged, d.clone(), &s).unwrap();
    }
    assert_eq!(merged.rows.len(), 100);
    let mut reversed = base;
    for d in docs.iter().rev() {
        reversed = merge(reversed, d.clone(), &s).unwrap();
    }
    assert_eq!(merged, reversed);
    // Idempotent and associative over splits.
    assert_eq!(merge(merged.clone(), merged.clone(), &s).unwrap(), merged);
    let left = docs[..37].iter().fold(Doc { p: merged.p.clone(), rows: vec![] }, |a, b| merge(a, b.clone(), &s).unwrap());
    let right = docs[37..].iter().fold(Doc { p: merged.p.clone(), rows: vec![] }, |a, b| merge(a, b.clone(), &s).unwrap());
    assert_eq!(merge(left, right, &s).unwrap(), merged);
}
