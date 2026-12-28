//! Freecord release registry: one publisher-signed record naming the latest
//! Freecord data-contract wasm hash and the protocol range clients must speak.
//! The contract parameters are the publisher's Ed25519 public key (a JSON
//! string, 43 base64url chars), so the contract key is
//! `blake3(registry_wasm_hash ‖ publisher)` and stays stable while this wasm is
//! frozen. All input is untrusted. State merges by highest `issued`, so an old
//! signed record can never replace a newer one (no rollback).
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_compact::{PublicKey, Signature};
use freenet_stdlib::prelude::*;
use serde::{Deserialize, Serialize};

type ResultOf<T> = Result<T, ContractError>;
const MAX_STATE: usize = 4096;
const MAX_COUNTER: u64 = 9_007_199_254_740_991;

fn require(ok: bool) -> ResultOf<()> {
    if ok {
        Ok(())
    } else {
        Err(ContractError::InvalidUpdate)
    }
}
fn parse<T: serde::de::DeserializeOwned>(raw: &[u8]) -> ResultOf<T> {
    require(!raw.is_empty() && raw.len() <= MAX_STATE)?;
    serde_json::from_slice(raw).map_err(|_| ContractError::InvalidState)
}
fn bytes<T: Serialize>(v: &T) -> ResultOf<Vec<u8>> {
    serde_json::to_vec(v).map_err(|_| ContractError::InvalidState)
}
fn b64(s: &str, len: usize) -> bool {
    s.len() == len
        && s.bytes()
            .all(|x| x.is_ascii_alphanumeric() || x == b'_' || x == b'-')
}

/// Signed payload. Field order is the signed JSON text order and must match the
/// client (`current, protocol, minProtocol, issued`).
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Body {
    current: String,
    protocol: u64,
    #[serde(rename = "minProtocol")]
    min_protocol: u64,
    issued: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Release {
    body: Body,
    sig: String,
}

/// The publisher key is the contract parameter.
fn publisher(params: &[u8]) -> ResultOf<String> {
    let key: String = parse(params)?;
    require(b64(&key, 43))?;
    Ok(key)
}

impl Release {
    fn check(&self, key: &str) -> ResultOf<()> {
        let b = &self.body;
        require(
            b.current.len() == 64
                && b.current
                    .bytes()
                    .all(|x| x.is_ascii_digit() || (b'a'..=b'f').contains(&x))
                && b.protocol >= 1
                && b.protocol <= MAX_COUNTER
                && b.min_protocol >= 1
                && b.min_protocol <= b.protocol
                && b.issued >= 1
                && b.issued <= MAX_COUNTER
                && b64(&self.sig, 86),
        )?;
        let bad = || ContractError::InvalidUpdate;
        let k = PublicKey::from_slice(&B64.decode(key).map_err(|_| bad())?).map_err(|_| bad())?;
        let s = Signature::from_slice(&B64.decode(&self.sig).map_err(|_| bad())?)
            .map_err(|_| bad())?;
        k.verify(bytes(b)?, &s).map_err(|_| bad())
    }
    /// Total order used by merge: newest `issued`, signature breaks ties.
    fn rank(&self) -> (u64, &str) {
        (self.body.issued, &self.sig)
    }
}

fn merge(a: Release, b: Release) -> Release {
    if a.rank() >= b.rank() {
        a
    } else {
        b
    }
}

struct Registry;
#[contract]
impl ContractInterface for Registry {
    fn validate_state(
        params: Parameters<'static>,
        state: State<'static>,
        _related: RelatedContracts<'static>,
    ) -> ResultOf<ValidateResult> {
        let ok = publisher(params.as_ref())
            .and_then(|k| parse::<Release>(state.as_ref())?.check(&k))
            .is_ok();
        Ok(if ok {
            ValidateResult::Valid
        } else {
            ValidateResult::Invalid
        })
    }
    fn update_state(
        params: Parameters<'static>,
        state: State<'static>,
        data: Vec<UpdateData<'static>>,
    ) -> ResultOf<UpdateModification<'static>> {
        let key = publisher(params.as_ref())?;
        let mut cur: Release = parse(state.as_ref())?;
        for d in &data {
            let mut apply = |raw: &[u8]| -> ResultOf<()> {
                if raw.is_empty() {
                    return Ok(());
                }
                let other: Release = parse(raw)?;
                other.check(&key)?;
                cur = merge(cur.clone(), other);
                Ok(())
            };
            match d {
                UpdateData::State(v) => apply(v.as_ref())?,
                UpdateData::Delta(v) => apply(v.as_ref())?,
                UpdateData::StateAndDelta { state, delta } => {
                    apply(state.as_ref())?;
                    apply(delta.as_ref())?;
                }
                _ => return Err(ContractError::InvalidUpdate),
            }
        }
        Ok(UpdateModification::valid(State::from(bytes(&cur)?)))
    }
    fn summarize_state(
        _: Parameters<'static>,
        state: State<'static>,
    ) -> ResultOf<StateSummary<'static>> {
        let r: Release = parse(state.as_ref())?;
        Ok(StateSummary::from(bytes(&r.rank())?))
    }
    fn get_state_delta(
        _: Parameters<'static>,
        state: State<'static>,
        summary: StateSummary<'static>,
    ) -> ResultOf<StateDelta<'static>> {
        let r: Release = parse(state.as_ref())?;
        if let Ok((issued, sig)) = parse::<(u64, String)>(summary.as_ref()) {
            if (issued, sig.as_str()) >= r.rank() {
                return Ok(StateDelta::from(Vec::new()));
            }
        }
        Ok(StateDelta::from(bytes(&r)?))
    }
}

#[cfg(test)]
mod tests;
