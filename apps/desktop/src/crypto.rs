//! The subset of `@freecord/crypto` a desktop client needs: URL-safe base64,
//! ed25519 identities, the x25519/HKDF room pair key, and AES-256-GCM boxes.
//! Mirrors `packages/crypto/src/keys.ts` byte for byte.

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use curve25519_dalek::edwards::CompressedEdwardsY;
use ed25519_dalek::{Signer, SigningKey};
use hkdf::Hkdf;
use rand::RngCore;
use serde_json::{Value, json};
use sha2::{Digest, Sha256, Sha512};
use x25519_dalek::{PublicKey, StaticSecret};

pub type Scope = [String; 4];

pub fn scope(room: &str, kind: &str, slot: &str) -> Scope {
    ["freecord.v2".into(), room.into(), kind.into(), slot.into()]
}

pub fn scope_json(s: &Scope) -> Value {
    Value::Array(s.iter().map(|x| Value::String(x.clone())).collect())
}

pub fn is_key(s: &str) -> bool {
    s.len() == 43 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

pub fn b64(bytes: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn raw(s: &str) -> Result<Vec<u8>, String> {
    URL_SAFE_NO_PAD
        .decode(s.as_bytes())
        .map_err(|e| format!("Invalid base64 key: {e}"))
}

fn seed_bytes(seed: &str) -> Result<[u8; 32], String> {
    let b = raw(seed)?;
    b.try_into().map_err(|_| "Invalid signing seed".to_string())
}

#[cfg(test)]
pub fn secret() -> String {
    let mut b = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut b);
    b64(&b)
}

pub fn pubkey(seed: &str) -> Result<String, String> {
    let key = SigningKey::from_bytes(&seed_bytes(seed)?);
    Ok(b64(key.verifying_key().as_bytes()))
}

pub fn sign(seed: &str, obj: &Value) -> Result<String, String> {
    let key = SigningKey::from_bytes(&seed_bytes(seed)?);
    let msg = serde_json::to_vec(obj).map_err(|e| e.to_string())?;
    Ok(b64(&key.sign(&msg).to_bytes()))
}

#[cfg(test)]
pub fn verify(key: &str, obj: &Value, sig: &str) -> bool {
    let Ok(kb) = raw(key) else { return false };
    let Ok(k) = <[u8; 32]>::try_from(kb.as_slice()) else { return false };
    let Ok(sb) = raw(sig) else { return false };
    let Ok(s) = <[u8; 64]>::try_from(sb.as_slice()) else { return false };
    let Ok(msg) = serde_json::to_vec(obj) else { return false };
    ed25519_dalek::VerifyingKey::from_bytes(&k)
        .map(|vk| vk.verify_strict(&msg, &ed25519_dalek::Signature::from_bytes(&s)).is_ok())
        .unwrap_or(false)
}

pub fn encrypt(key: &str, obj: &Value, context: &Value) -> Result<String, String> {
    let kb = raw(key)?;
    let cipher = Aes256Gcm::new_from_slice(&kb).map_err(|e| e.to_string())?;
    let mut nonce = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce);
    let plain = serde_json::to_vec(obj).map_err(|e| e.to_string())?;
    let aad = serde_json::to_vec(context).map_err(|e| e.to_string())?;
    let enc = cipher
        .encrypt(Nonce::from_slice(&nonce), Payload { msg: &plain, aad: &aad })
        .map_err(|_| "Encryption failed".to_string())?;
    let mut out = Vec::with_capacity(12 + enc.len());
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&enc);
    Ok(b64(&out))
}

pub fn decrypt(key: &str, boxed: &str, context: &Value) -> Result<Value, String> {
    let kb = raw(key)?;
    let cipher = Aes256Gcm::new_from_slice(&kb).map_err(|e| e.to_string())?;
    let bytes = raw(boxed)?;
    if bytes.len() < 13 {
        return Err("Box too short".into());
    }
    let aad = serde_json::to_vec(context).map_err(|e| e.to_string())?;
    let plain = cipher
        .decrypt(
            Nonce::from_slice(&bytes[..12]),
            Payload { msg: &bytes[12..], aad: &aad },
        )
        .map_err(|_| "Could not decrypt row".to_string())?;
    serde_json::from_slice(&plain).map_err(|e| format!("Invalid decrypted JSON: {e}"))
}

/// The room pair key: X25519(ed25519 seed, other ed25519 key) mixed with HKDF-SHA256.
pub fn pair(seed: &str, other: &str, room: &str) -> Result<String, String> {
    let hash = Sha512::digest(seed_bytes(seed)?);
    let secret = StaticSecret::from(<[u8; 32]>::try_from(&hash[..32]).unwrap());
    let other_bytes = raw(other)?;
    let other_arr: [u8; 32] = other_bytes.try_into().map_err(|_| "Invalid peer key".to_string())?;
    let point = CompressedEdwardsY(other_arr)
        .decompress()
        .ok_or("Invalid peer key point")?
        .to_montgomery();
    let shared = secret.diffie_hellman(&PublicKey::from(point.to_bytes()));
    let salt = serde_json::to_vec(&room).map_err(|e| e.to_string())?;
    let info = serde_json::to_vec("Freecord v2 pair").map_err(|e| e.to_string())?;
    let hk = Hkdf::<Sha256>::new(Some(&salt), shared.as_bytes());
    let mut out = [0u8; 32];
    hk.expand(&info, &mut out).map_err(|_| "HKDF expand failed".to_string())?;
    Ok(b64(&out))
}

pub fn new_id() -> String {
    let mut b = [0u8; 15];
    rand::thread_rng().fill_bytes(&mut b);
    b64(&b)
}

/// The entry signature domain, mirroring `row()` in keys.ts.
pub fn entry_sig_value(
    s: &Scope,
    policy_sig: &str,
    who: &str,
    id: &str,
    op: &str,
    t: u64,
    rev: u64,
    data: &str,
    auth: &[String],
) -> Value {
    json!([
        "entry",
        scope_json(s),
        policy_sig,
        who,
        id,
        op,
        t,
        rev,
        data,
        auth
    ])
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct Policy {
    pub v: u64,
    pub epoch: u64,
    #[serde(default)]
    pub write: Vec<String>,
    #[serde(default)]
    pub deny: Vec<String>,
    #[serde(default)]
    pub carry: Vec<String>,
    #[serde(default)]
    pub boxes: std::collections::BTreeMap<String, String>,
    pub sig: String,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct Entry {
    pub who: String,
    pub id: String,
    pub op: String,
    pub t: u64,
    pub rev: u64,
    pub data: String,
    #[serde(default)]
    pub auth: Vec<String>,
    pub policy: String,
    pub sig: String,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct Doc {
    pub p: Policy,
    pub rows: Vec<Entry>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_a_box_and_a_shared_pair_key() {
        let a = secret();
        let b = secret();
        let room = pubkey(&a).unwrap();
        let pub_a = pubkey(&a).unwrap();
        let pub_b = pubkey(&b).unwrap();
        let pa = pair(&a, &pub_b, &room).unwrap();
        let pb = pair(&b, &pub_a, &room).unwrap();
        assert_eq!(pa, pb);
        let boxed = encrypt(&pa, &json!({"k": "post", "text": "xin chào"}), &json!(["ctx", 1])).unwrap();
        let out = decrypt(&pb, &boxed, &json!(["ctx", 1])).unwrap();
        assert_eq!(out["text"], "xin chào");
        assert!(decrypt(&pb, &boxed, &json!(["ctx", 2])).is_err());
    }

    #[test]
    fn matches_the_typescript_crypto_vectors() {
        let seed_a = "AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA";
        let seed_b_bytes: Vec<u8> = (101u8..=132).collect();
        let seed_b = b64(&seed_b_bytes);
        assert_eq!(pubkey(seed_a).unwrap(), "ebVWLo_mVPlAeLES6KmLp5AfhTrmlb7X4OORC60ElmQ");
        assert_eq!(pubkey(&seed_b).unwrap(), "2inpWwLgD_oVZFd1-x0roiKhlDOV7qBrlOLAV7e-adA");
        assert_eq!(
            pair(seed_a, &pubkey(&seed_b).unwrap(), "ROOM").unwrap(),
            "tHDdsYkvhgimq1nv_tzNBZq2Oj7VCfSJeXH5Pl_JIuw"
        );
        assert_eq!(
            sign(seed_a, &json!(["entry", "x", 1])).unwrap(),
            "OAYHyHazQwHyglt0STi_VEpjcvhIDFA4AalVewfAzeb4O9QsuKaa9UL5f-pQZFn7_R8VHOi0JYJ1LIP2jMmCDw"
        );
    }

    #[test]
    fn signs_and_verifies_entries() {
        let seed = secret();
        let who = pubkey(&seed).unwrap();
        assert!(is_key(&who));
        let msg = json!(["entry", ["a"], "p", who.clone(), "id", "post", 1, 2, "data", []]);
        let sig = sign(&seed, &msg).unwrap();
        assert!(verify(&who, &msg, &sig));
    }
}
