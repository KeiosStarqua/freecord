//! Freecord preserve delegate: stores the contract instance ids (base58) that a
//! web app wants to keep alive, per attested app origin, and emits bounded
//! `GetContractRequest` + `SubscribeContractRequest` batches on periodic
//! `WakeupFired` events. It only holds ids, never state or keys, and cannot
//! PUT contracts. All input is untrusted.
use freenet_stdlib::prelude::*;
use serde::Deserialize;

const MAX_REQUEST: usize = 16384;
const MAX_SCOPES: usize = 256;
const MAX_APPS: usize = 64;
const MAX_REQUESTS: usize = 64;
const MIN_ID_LEN: usize = 32;
const MAX_ID_LEN: usize = 44;
const KEY_PREFIX: &[u8] = b"freecord.preserve.scopes.v1:";
const APPS_KEY: &[u8] = b"freecord.preserve.apps.v1";
const CURSOR_KEY: &[u8] = b"freecord.preserve.cursor.v1";
const WAKEUP_TAG: &[u8] = b"preserve";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    op: String,
    scopes: Option<Vec<String>>,
}

/// Secret storage the delegate logic needs; `DelegateCtx` implements it in the
/// node, tests use an in-memory map.
trait Secrets {
    fn get(&self, key: &[u8]) -> Option<Vec<u8>>;
    fn set(&mut self, key: &[u8], value: &[u8]) -> bool;
    fn remove(&mut self, key: &[u8]) -> bool;
}

impl Secrets for DelegateCtx {
    fn get(&self, key: &[u8]) -> Option<Vec<u8>> {
        self.get_secret(key)
    }
    fn set(&mut self, key: &[u8], value: &[u8]) -> bool {
        self.set_secret(key, value)
    }
    fn remove(&mut self, key: &[u8]) -> bool {
        self.remove_secret(key)
    }
}

fn secret_key(app: &[u8]) -> Vec<u8> {
    let mut k = KEY_PREFIX.to_vec();
    k.extend_from_slice(app);
    k
}

fn valid_scope(s: &str) -> bool {
    (MIN_ID_LEN..=MAX_ID_LEN).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() && b != b'0' && b != b'O' && b != b'I' && b != b'l')
}

fn err(reason: &str) -> Vec<u8> {
    format!("{{\"ok\":false,\"error\":\"{reason}\"}}").into_bytes()
}

fn encode_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn decode_hex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 {
        return None;
    }
    let digit = |b: u8| -> Option<u8> {
        match b {
            b'0'..=b'9' => Some(b - b'0'),
            b'a'..=b'f' => Some(b - b'a' + 10),
            _ => None,
        }
    };
    let mut out = Vec::with_capacity(s.len() / 2);
    for pair in s.as_bytes().as_chunks::<2>().0 {
        out.push((digit(pair[0])? << 4) | digit(pair[1])?);
    }
    Some(out)
}

/// Read the app registry (hex app ids). Corrupt entries are skipped.
fn read_apps(store: &impl Secrets) -> Vec<Vec<u8>> {
    let Some(raw) = store.get(APPS_KEY) else {
        return Vec::new();
    };
    let Ok(list) = serde_json::from_slice::<Vec<String>>(&raw) else {
        return Vec::new();
    };
    let mut apps: Vec<Vec<u8>> = list
        .iter()
        .filter_map(|h| decode_hex(h))
        .filter(|a| !a.is_empty())
        .collect();
    apps.sort();
    apps.dedup();
    apps.truncate(MAX_APPS);
    apps
}

fn write_apps(store: &mut impl Secrets, apps: &[Vec<u8>]) -> bool {
    let encoded: Vec<String> = apps.iter().map(|a| encode_hex(a)).collect();
    let Ok(json) = serde_json::to_vec(&encoded) else {
        return false;
    };
    store.set(APPS_KEY, &json)
}

/// Read stored scopes for one app; valid strings only, sorted and unique.
fn read_scopes(store: &impl Secrets, app: &[u8]) -> Vec<String> {
    let Some(raw) = store.get(&secret_key(app)) else {
        return Vec::new();
    };
    let Ok(list) = serde_json::from_slice::<Vec<String>>(&raw) else {
        return Vec::new();
    };
    let mut scopes: Vec<String> = list.into_iter().filter(|s| valid_scope(s)).collect();
    scopes.sort();
    scopes.dedup();
    scopes
}

/// Handle one request for `app` (the attested web app contract id bytes).
fn handle(store: &mut impl Secrets, app: Option<&[u8]>, raw: &[u8]) -> Vec<u8> {
    let Some(app) = app else {
        return err("origin");
    };
    if raw.len() > MAX_REQUEST {
        return err("size");
    }
    let Ok(req) = serde_json::from_slice::<Request>(raw) else {
        return err("request");
    };
    match (req.op.as_str(), req.scopes) {
        ("get", None) => {
            let scopes = read_scopes(store, app);
            match serde_json::to_string(&scopes) {
                Ok(list) => format!("{{\"ok\":true,\"scopes\":{list}}}").into_bytes(),
                Err(_) => err("store"),
            }
        }
        ("set", Some(scopes)) => {
            if scopes.len() > MAX_SCOPES || scopes.iter().any(|s| !valid_scope(s)) {
                return err("scope");
            }
            let mut scopes: Vec<String> = scopes;
            scopes.sort();
            scopes.dedup();
            let mut apps = read_apps(store);
            if scopes.is_empty() {
                store.remove(&secret_key(app));
                apps.retain(|a| a != app);
                if !write_apps(store, &apps) {
                    return err("store");
                }
                return br#"{"ok":true}"#.to_vec();
            }
            let Ok(json) = serde_json::to_vec(&scopes) else {
                return err("store");
            };
            if !store.set(&secret_key(app), &json) {
                return err("store");
            }
            let known = apps.iter().any(|a| a == app);
            if !known {
                if apps.len() >= MAX_APPS {
                    store.remove(&secret_key(app));
                    return err("store");
                }
                apps.push(app.to_vec());
                apps.sort();
                if !write_apps(store, &apps) {
                    store.remove(&secret_key(app));
                    return err("store");
                }
            }
            br#"{"ok":true}"#.to_vec()
        }
        ("clear", None) => {
            store.remove(&secret_key(app));
            let apps = read_apps(store);
            let apps: Vec<Vec<u8>> = apps.into_iter().filter(|a| a != app).collect();
            if !write_apps(store, &apps) {
                return err("store");
            }
            br#"{"ok":true}"#.to_vec()
        }
        _ => err("request"),
    }
}

/// Collect bounded, deterministic GET+SUBSCRIBE requests from all stored apps.
/// When there are more ids than one wake-up covers, rotate through them across
/// wake-ups so every preserved contract is visited.
fn wakeup_requests(store: &mut impl Secrets) -> Vec<OutboundDelegateMsg> {
    let mut ids: Vec<ContractInstanceId> = Vec::new();
    for app in read_apps(store) {
        for scope in read_scopes(store, &app) {
            let Ok(id) = scope.parse::<ContractInstanceId>() else {
                continue;
            };
            if id.encode() != scope || ids.contains(&id) {
                continue;
            }
            ids.push(id);
        }
    }
    if ids.is_empty() {
        return Vec::new();
    }
    let cursor = store
        .get(CURSOR_KEY)
        .and_then(|v| std::str::from_utf8(&v).ok()?.parse::<usize>().ok())
        .unwrap_or(0)
        % ids.len();
    let count = ids.len().min(MAX_REQUESTS);
    let mut picked = Vec::with_capacity(count);
    for offset in 0..count {
        picked.push(ids[(cursor + offset) % ids.len()]);
    }
    let next = if ids.len() > MAX_REQUESTS {
        (cursor + count) % ids.len()
    } else {
        0
    };
    store.set(CURSOR_KEY, next.to_string().as_bytes());
    let mut out = Vec::with_capacity(picked.len() * 2);
    for id in picked {
        out.push(OutboundDelegateMsg::GetContractRequest(
            GetContractRequest::new(id),
        ));
        out.push(OutboundDelegateMsg::SubscribeContractRequest(
            SubscribeContractRequest::new(id),
        ));
    }
    out
}

pub struct PreserveDelegate;

#[delegate(manifest(
    lifecycle = [NodeStarted],
    capabilities = [Background],
    wakeups = [preserve = 3600],
))]
impl DelegateInterface for PreserveDelegate {
    fn process(
        ctx: &mut DelegateCtx,
        _parameters: Parameters<'static>,
        origin: Option<MessageOrigin>,
        message: InboundDelegateMsg,
    ) -> Result<Vec<OutboundDelegateMsg>, DelegateError> {
        match message {
            InboundDelegateMsg::ApplicationMessage(msg) => {
                let app = match &origin {
                    Some(MessageOrigin::WebApp(id)) => Some(id.as_bytes()),
                    _ => None,
                };
                let payload = handle(ctx, app, &msg.payload);
                let mut reply = ApplicationMessage::new(payload);
                reply.context = msg.context;
                reply.processed = true;
                Ok(vec![OutboundDelegateMsg::ApplicationMessage(reply)])
            }
            InboundDelegateMsg::WakeupFired { tag } if tag == WAKEUP_TAG => {
                Ok(wakeup_requests(ctx))
            }
            _ => Ok(vec![]),
        }
    }
}

#[cfg(test)]
mod tests;
