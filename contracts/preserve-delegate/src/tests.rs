use super::*;
use std::collections::HashMap;

#[derive(Default)]
struct Mem(HashMap<Vec<u8>, Vec<u8>>);
impl Secrets for Mem {
    fn get(&self, key: &[u8]) -> Option<Vec<u8>> {
        self.0.get(key).cloned()
    }
    fn set(&mut self, key: &[u8], value: &[u8]) -> bool {
        self.0.insert(key.to_vec(), value.to_vec());
        true
    }
    fn remove(&mut self, key: &[u8]) -> bool {
        self.0.remove(key).is_some()
    }
}

fn s(v: Vec<u8>) -> String {
    String::from_utf8(v).unwrap()
}

fn id(byte: u8) -> String {
    ContractInstanceId::new([byte; 32]).encode()
}

fn set(scopes: &[String]) -> Vec<u8> {
    format!(
        "{{\"op\":\"set\",\"scopes\":[{}]}}",
        scopes
            .iter()
            .map(|x| format!("\"{x}\""))
            .collect::<Vec<_>>()
            .join(",")
    )
    .into_bytes()
}

#[test]
fn test_id_is_valid_scope() {
    let x = id(1);
    assert!(valid_scope(&x), "{x} len {}", x.len());
    assert!((MIN_ID_LEN..=MAX_ID_LEN).contains(&x.len()));
}

#[test]
fn set_get_clear_roundtrip() {
    let mut m = Mem::default();
    let app = Some(&[1u8; 32][..]);
    assert_eq!(
        s(handle(&mut m, app, br#"{"op":"get"}"#)),
        r#"{"ok":true,"scopes":[]}"#
    );
    let a = id(1);
    let b = id(2);
    assert_eq!(s(handle(&mut m, app, &set(&[b.clone(), a.clone(), b.clone()]))), r#"{"ok":true}"#);
    assert_eq!(
        s(handle(&mut m, app, br#"{"op":"get"}"#)),
        format!("{{\"ok\":true,\"scopes\":[\"{a}\",\"{b}\"]}}")
    );
    assert_eq!(s(handle(&mut m, app, br#"{"op":"clear"}"#)), r#"{"ok":true}"#);
    assert_eq!(s(handle(&mut m, app, br#"{"op":"clear"}"#)), r#"{"ok":true}"#);
    assert_eq!(
        s(handle(&mut m, app, br#"{"op":"get"}"#)),
        r#"{"ok":true,"scopes":[]}"#
    );
    assert!(read_apps(&m).is_empty());
}

#[test]
fn empty_set_unregisters_app() {
    let mut m = Mem::default();
    let app = Some(&[1u8; 32][..]);
    handle(&mut m, app, &set(&[id(1)]));
    assert_eq!(read_apps(&m), vec![vec![1u8; 32]]);
    assert_eq!(s(handle(&mut m, app, br#"{"op":"set","scopes":[]}"#)), r#"{"ok":true}"#);
    assert_eq!(s(handle(&mut m, app, br#"{"op":"get"}"#)), r#"{"ok":true,"scopes":[]}"#);
    assert!(read_apps(&m).is_empty());
}

#[test]
fn per_app_isolation_and_registry_multiple_apps() {
    let mut m = Mem::default();
    let a1 = [1u8; 32];
    let a2 = [2u8; 32];
    let s1 = id(1);
    let s2 = id(2);
    handle(&mut m, Some(&a1), &set(std::slice::from_ref(&s1)));
    handle(&mut m, Some(&a2), &set(std::slice::from_ref(&s2)));
    assert_eq!(
        s(handle(&mut m, Some(&a1), br#"{"op":"get"}"#)),
        format!("{{\"ok\":true,\"scopes\":[\"{s1}\"]}}")
    );
    assert_eq!(
        s(handle(&mut m, Some(&a2), br#"{"op":"get"}"#)),
        format!("{{\"ok\":true,\"scopes\":[\"{s2}\"]}}")
    );
    assert_eq!(
        s(handle(&mut m, Some(&[3u8; 32]), br#"{"op":"get"}"#)),
        r#"{"ok":true,"scopes":[]}"#
    );
    let apps = read_apps(&m);
    assert_eq!(apps, vec![a1.to_vec(), a2.to_vec()]);
    handle(&mut m, Some(&a1), br#"{"op":"clear"}"#);
    assert_eq!(read_apps(&m), vec![a2.to_vec()]);
    assert_eq!(
        s(handle(&mut m, Some(&a2), br#"{"op":"get"}"#)),
        format!("{{\"ok\":true,\"scopes\":[\"{s2}\"]}}")
    );
}

#[test]
fn rejects_missing_origin_without_touching_secrets() {
    let mut m = Mem::default();
    let payload = set(&[id(1)]);
    assert_eq!(s(handle(&mut m, None, &payload)), r#"{"ok":false,"error":"origin"}"#);
    assert!(m.0.is_empty());
}

#[test]
fn rejects_bad_requests() {
    let mut m = Mem::default();
    let app = Some(&[1u8; 32][..]);
    for raw in [
        &b""[..],
        b"not json",
        br#"{"op":"nope"}"#,
        br#"{"op":"get","extra":1}"#,
        br#"{"op":"get","scopes":[]}"#,
        br#"{"op":"set"}"#,
        br#"{"op":"clear","scopes":[]}"#,
        br#"{"op":"set","scopes":"x"}"#,
        &[0xff, 0xfe][..],
    ] {
        assert_eq!(s(handle(&mut m, app, raw)), r#"{"ok":false,"error":"request"}"#);
    }
    for bad in [
        String::new(),
        "short".to_string(),
        "0".repeat(44),
        "O".repeat(40),
        "I".repeat(40),
        "l".repeat(40),
        "+".repeat(40),
        "a".repeat(45),
    ] {
        assert_eq!(s(handle(&mut m, app, &set(&[bad]))), r#"{"ok":false,"error":"scope"}"#);
    }
    // One id past MAX_SCOPES is rejected by the count check.
    let too_many: Vec<String> = (0..=MAX_SCOPES)
        .map(|_| id(1))
        .chain(std::iter::once(id(2)))
        .collect();
    assert_eq!(s(handle(&mut m, app, &set(&too_many))), r#"{"ok":false,"error":"scope"}"#);
    let big = vec![b' '; MAX_REQUEST + 1];
    assert_eq!(s(handle(&mut m, app, &big)), r#"{"ok":false,"error":"size"}"#);
    assert!(m.0.is_empty());
}

#[test]
fn rejects_129th_app() {
    let mut m = Mem::default();
    for i in 0..MAX_APPS {
        let mut app = [0u8; 32];
        app[0] = i as u8;
        app[1] = 1;
        assert_eq!(s(handle(&mut m, Some(&app), &set(&[id(1)]))), r#"{"ok":true}"#);
    }
    let mut extra = [0u8; 32];
    extra[0] = 255;
    assert_eq!(s(handle(&mut m, Some(&extra), &set(&[id(1)]))), r#"{"ok":false,"error":"store"}"#);
    assert!(!m.0.contains_key(&secret_key(&extra)));
    // Existing app can still update.
    let mut app = [0u8; 32];
    app[0] = 0;
    app[1] = 1;
    assert_eq!(s(handle(&mut m, Some(&app), &set(&[id(2)]))), r#"{"ok":true}"#);
}

#[test]
fn corrupt_stored_scopes_read_as_empty() {
    let mut m = Mem::default();
    let app = &[1u8; 32][..];
    m.0.insert(secret_key(app), b"bad".to_vec());
    assert_eq!(
        s(handle(&mut m, Some(app), br#"{"op":"get"}"#)),
        r#"{"ok":true,"scopes":[]}"#
    );
}

fn requested_ids(out: &[OutboundDelegateMsg]) -> Vec<String> {
    out.iter()
        .filter_map(|m| match m {
            OutboundDelegateMsg::GetContractRequest(r) => Some(r.contract_id.encode()),
            _ => None,
        })
        .collect()
}

#[test]
fn wakeup_collects_requests_bounded_and_deterministic() {
    let mut m = Mem::default();
    assert!(wakeup_requests(&mut m).is_empty());
    handle(&mut m, Some(&[2u8; 32]), &set(&[id(2), id(1)]));
    handle(&mut m, Some(&[1u8; 32]), &set(&[id(1), id(3)]));
    let out = wakeup_requests(&mut m);
    assert_eq!(out.len(), 6);
    let mut ids = requested_ids(&out);
    ids.sort();
    let mut expected = vec![id(1), id(2), id(3)];
    expected.sort();
    assert_eq!(ids, expected);
    // Every id gets a Get and a Subscribe in order.
    for pair in out.chunks(2) {
        assert!(matches!(pair[0], OutboundDelegateMsg::GetContractRequest(_)));
        assert!(matches!(pair[1], OutboundDelegateMsg::SubscribeContractRequest(_)));
    }
    // Bounded to MAX_REQUESTS per wake-up and rotates through the rest.
    let mut m2 = Mem::default();
    let many: Vec<String> = (0..200u16)
        .map(|i| {
            let mut b = [0u8; 32];
            b[0] = i as u8;
            b[1] = (i >> 8) as u8;
            ContractInstanceId::new(b).encode()
        })
        .collect();
    handle(&mut m2, Some(&[9u8; 32]), &set(&many));
    let first = requested_ids(&wakeup_requests(&mut m2));
    assert_eq!(first.len(), MAX_REQUESTS);
    let second = requested_ids(&wakeup_requests(&mut m2));
    assert_eq!(second.len(), MAX_REQUESTS);
    assert!(!second.contains(&first[0]));
    let third = requested_ids(&wakeup_requests(&mut m2));
    let fourth = requested_ids(&wakeup_requests(&mut m2));
    let mut seen: Vec<String> = [first, second, third, fourth].concat();
    seen.sort();
    seen.dedup();
    assert_eq!(seen.len(), 200);
}

#[test]
fn wakeup_ignores_corrupt_secrets() {
    let mut m = Mem::default();
    m.0.insert(APPS_KEY.to_vec(), b"not json".to_vec());
    assert!(wakeup_requests(&mut m).is_empty());

    let app = [1u8; 32];
    m.0.insert(APPS_KEY.to_vec(), format!("[\"{}\",\"zz\",\"{}\"]", encode_hex(&app), encode_hex(&[2u8; 32])).into_bytes());
    m.0.insert(secret_key(&app), b"broken".to_vec());
    m.0.insert(secret_key(&[2u8; 32]), br#"["not-an-id","aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]"#.to_vec());
    assert!(wakeup_requests(&mut m).is_empty());

    m.0.insert(secret_key(&[2u8; 32]), format!("[\"{}\"]", id(5)).into_bytes());
    assert_eq!(requested_ids(&wakeup_requests(&mut m)), vec![id(5)]);
}

#[test]
fn hex_roundtrip() {
    assert_eq!(decode_hex(&encode_hex(&[0, 1, 0xab, 0xff])), Some(vec![0, 1, 0xab, 0xff]));
    assert_eq!(decode_hex("abc"), None);
    assert_eq!(decode_hex("zz"), None);
    assert_eq!(decode_hex("AB"), None);
}
