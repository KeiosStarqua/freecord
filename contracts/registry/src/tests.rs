//! Unit tests: signature binding, field validation, no-rollback merge and the
//! contract entry points with real Ed25519 signatures.
use super::*;
use ed25519_compact::{KeyPair, Seed};

const HASH: &str = "dcb023452b57b0650d16117c37593c76bc0e7c8a6fb2b23580a31860d18700c7";

fn pair(n: u8) -> (KeyPair, String) {
    let kp = KeyPair::from_seed(Seed::new([n; 32]));
    let key = B64.encode(*kp.pk);
    (kp, key)
}
fn body(issued: u64) -> Body {
    Body {
        current: HASH.into(),
        protocol: 2,
        min_protocol: 1,
        issued,
    }
}
fn signed(kp: &KeyPair, b: Body) -> Release {
    let sig = B64.encode(*kp.sk.sign(serde_json::to_vec(&b).unwrap(), None));
    Release { body: b, sig }
}
fn params(key: &str) -> Parameters<'static> {
    Parameters::from(serde_json::to_vec(key).unwrap())
}
fn state(r: &Release) -> State<'static> {
    State::from(serde_json::to_vec(r).unwrap())
}

#[test]
fn signed_body_text_matches_client_order() {
    // The JS client signs JSON.stringify of this exact text.
    let text = String::from_utf8(serde_json::to_vec(&body(7)).unwrap()).unwrap();
    assert_eq!(
        text,
        format!(r#"{{"current":"{HASH}","protocol":2,"minProtocol":1,"issued":7}}"#)
    );
}

#[test]
fn accepts_publisher_signature_and_rejects_everything_else() {
    let (kp, key) = pair(1);
    let (other, other_key) = pair(2);
    let ok = signed(&kp, body(10));
    assert!(ok.check(&key).is_ok());
    // wrong publisher key
    assert!(ok.check(&other_key).is_err());
    // signed by someone else
    assert!(signed(&other, body(10)).check(&key).is_err());
    // tampered body keeps the old signature
    let mut t = ok.clone();
    t.body.protocol = 3;
    assert!(t.check(&key).is_err());
    let mut t = ok.clone();
    t.body.current = "0".repeat(64);
    assert!(t.check(&key).is_err());
}

#[test]
fn rejects_malformed_fields() {
    let (kp, key) = pair(1);
    let bad = |f: fn(&mut Body)| {
        let mut b = body(10);
        f(&mut b);
        signed(&kp, b).check(&key).is_err()
    };
    assert!(bad(|b| b.current = HASH.to_uppercase()));
    assert!(bad(|b| b.current = "abc".into()));
    assert!(bad(|b| b.protocol = 0));
    assert!(bad(|b| b.min_protocol = 0));
    assert!(bad(|b| b.min_protocol = 3)); // > protocol (2)
    assert!(bad(|b| b.issued = 0));
    assert!(bad(|b| b.issued = MAX_COUNTER + 1));
    let mut r = signed(&kp, body(10));
    r.sig = "x".repeat(86);
    assert!(r.check(&key).is_err());
}

#[test]
fn publisher_param_must_be_a_43_char_key() {
    let (_, key) = pair(1);
    assert!(publisher(&serde_json::to_vec(&key).unwrap()).is_ok());
    assert!(publisher(b"\"short\"").is_err());
    assert!(publisher(b"not json").is_err());
    assert!(publisher(b"").is_err());
}

#[test]
fn merge_is_newest_wins_and_commutative() {
    let (kp, _) = pair(1);
    let (old, new) = (signed(&kp, body(5)), signed(&kp, body(9)));
    assert_eq!(merge(old.clone(), new.clone()), new);
    assert_eq!(merge(new.clone(), old.clone()), new);
    assert_eq!(merge(new.clone(), new.clone()), new);
    // same `issued`, different content: deterministic by signature
    let mut b = body(9);
    b.protocol = 3;
    let tie = signed(&kp, b);
    assert_eq!(merge(new.clone(), tie.clone()), merge(tie, new));
}

#[test]
fn update_state_applies_newer_and_refuses_rollback_or_forgery() {
    let (kp, key) = pair(1);
    let (evil, _) = pair(9);
    let (old, new) = (signed(&kp, body(5)), signed(&kp, body(9)));
    let run = |cur: &Release, upd: &Release| {
        Registry::update_state(
            params(&key),
            state(cur),
            vec![UpdateData::State(state(upd))],
        )
    };
    let out = run(&old, &new).unwrap();
    assert_eq!(
        serde_json::from_slice::<Release>(out.unwrap_valid().as_ref()).unwrap(),
        new
    );
    // an older signed record cannot replace a newer one
    let out = run(&new, &old).unwrap();
    assert_eq!(
        serde_json::from_slice::<Release>(out.unwrap_valid().as_ref()).unwrap(),
        new
    );
    // forged record is an error, not a silent no-op
    assert!(run(&new, &signed(&evil, body(99))).is_err());
}

#[test]
fn validate_state_and_summary_roundtrip() {
    let (kp, key) = pair(1);
    let r = signed(&kp, body(4));
    let v = Registry::validate_state(params(&key), state(&r), RelatedContracts::default()).unwrap();
    assert!(matches!(v, ValidateResult::Valid));
    let (_, other_key) = pair(2);
    let v = Registry::validate_state(params(&other_key), state(&r), RelatedContracts::default())
        .unwrap();
    assert!(matches!(v, ValidateResult::Invalid));

    let sum = Registry::summarize_state(params(&key), state(&r)).unwrap();
    // peer already up to date -> empty delta
    let d = Registry::get_state_delta(params(&key), state(&r), sum.clone()).unwrap();
    assert!(d.as_ref().is_empty());
    // peer behind -> full record
    let newer = signed(&kp, body(8));
    let d = Registry::get_state_delta(params(&key), state(&newer), sum).unwrap();
    assert_eq!(serde_json::from_slice::<Release>(d.as_ref()).unwrap(), newer);
    // garbage summary -> full record, never an error
    let d = Registry::get_state_delta(params(&key), state(&r), StateSummary::from(b"zz".to_vec()))
        .unwrap();
    assert_eq!(serde_json::from_slice::<Release>(d.as_ref()).unwrap(), r);
}
