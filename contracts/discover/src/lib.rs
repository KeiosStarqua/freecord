//! Freecord Discover: a global, shared directory of owner-signed public
//! community listings. Any community owner may publish, update or close their
//! own entry; one latest entry per owner. All input is untrusted.
//!
//! Contract parameters are the scope `["freecord.discover.v1","main"]`, so the
//! contract key is `blake3(discover_wasm_hash ‖ params)` and stays stable while
//! this wasm is frozen. State is `{"entries":[Entry...]}`. Merge keeps the
//! higher `(updated, sig)` per owner, so a newer closed tombstone prevents an
//! older open entry from resurrecting. The state is capped at 512 entries (the
//! newest by `(updated, owner)` survive) and stored sorted by `owner`.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_compact::{PublicKey, Signature};
use freenet_stdlib::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

type ResultOf<T> = Result<T, ContractError>;
const MAX_STATE: usize = 6_000_000;
const MAX_COUNTER: u64 = 9_007_199_254_740_991;
const MAX_ENTRIES: usize = 512;
const MAX_MEMBERS: u64 = 100_000_000;

const CATEGORIES: [&str; 10] = [
    "gaming",
    "music",
    "entertainment",
    "tech",
    "education",
    "student",
    "art",
    "social",
    "sports",
    "other",
];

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
fn no_control(s: &str) -> bool {
    !s.chars().any(|c| c.is_control())
}
fn tag_ok(t: &str) -> bool {
    (1..=32).contains(&t.len())
        && t.bytes()
            .all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || x == b'-')
}
fn lang_ok(l: &str) -> bool {
    l.is_empty() || (2..=8).contains(&l.len()) && l.bytes().all(|x| x.is_ascii_lowercase())
}

/// Signed payload body. Field order is the signed JSON text order and must match
/// the client (`v, owner, updated, name, description, category, tags, language,
/// members, open, invite`), wrapped as `["discover", body]` before signing.
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Body {
    v: u64,
    owner: String,
    updated: u64,
    name: String,
    description: String,
    category: String,
    tags: Vec<String>,
    language: String,
    members: u64,
    open: bool,
    invite: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Entry {
    v: u64,
    owner: String,
    updated: u64,
    name: String,
    description: String,
    category: String,
    tags: Vec<String>,
    language: String,
    members: u64,
    open: bool,
    invite: String,
    sig: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Doc {
    entries: Vec<Entry>,
}

/// The scope `["freecord.discover.v1","main"]` is the contract parameter.
fn scope(p: &[u8]) -> ResultOf<()> {
    let s: (String, String) = parse(p)?;
    require(s.0 == "freecord.discover.v1" && s.1 == "main")
}

impl Entry {
    fn body(&self) -> Body {
        Body {
            v: self.v,
            owner: self.owner.clone(),
            updated: self.updated,
            name: self.name.clone(),
            description: self.description.clone(),
            category: self.category.clone(),
            tags: self.tags.clone(),
            language: self.language.clone(),
            members: self.members,
            open: self.open,
            invite: self.invite.clone(),
        }
    }
    fn check(&self) -> ResultOf<()> {
        let b = self.body();
        require(
            b.v == 1
                && b64(&b.owner, 43)
                && b.updated >= 1
                && b.updated <= MAX_COUNTER
                && b.name.len() <= 72
                && no_control(&b.name)
                && (!b.open || !b.name.trim().is_empty())
                && b.description.len() <= 280
                && no_control(&b.description)
                && CATEGORIES.contains(&b.category.as_str())
                && b.tags.len() <= 10
                && b.tags.iter().all(|t| tag_ok(t))
                && lang_ok(&b.language)
                && b.members <= MAX_MEMBERS
                && b64(&self.sig, 86),
        )?;
        if b.open {
            require(
                b.invite.starts_with("FC2.")
                    && b.invite.len() > 4
                    && b.invite.len() <= 2048
                    && b.invite[4..]
                        .bytes()
                        .all(|x| x.is_ascii_alphanumeric() || x == b'_' || x == b'-'),
            )?;
        } else {
            require(b.invite.is_empty())?;
        }
        let bad = || ContractError::InvalidUpdate;
        let bytes = bytes(&("discover", &b)).map_err(|_| bad())?;
        let k = PublicKey::from_slice(&B64.decode(&b.owner).map_err(|_| bad())?).map_err(|_| bad())?;
        let s = Signature::from_slice(&B64.decode(&self.sig).map_err(|_| bad())?)
            .map_err(|_| bad())?;
        k.verify(&bytes, &s).map_err(|_| bad())
    }
    /// Per-owner order: newest `updated`, signature breaks ties.
    fn rank(&self) -> (u64, &str) {
        (self.updated, &self.sig)
    }
}

/// Merge one incoming (already validated) entry into the per-owner map.
fn merge_entry(map: &mut BTreeMap<String, Entry>, e: Entry) {
    match map.get(&e.owner) {
        Some(old) if old.rank() >= e.rank() => {}
        _ => {
            map.insert(e.owner.clone(), e);
        }
    }
}

/// Enforce the state cap and deterministic ordering: at most 512 entries (the
/// newest by `(updated, owner)` survive), stored sorted ascending by `owner`.
fn finalize(entries: Vec<Entry>) -> Vec<Entry> {
    let mut out = entries;
    if out.len() > MAX_ENTRIES {
        out.sort_by(|a, b| (b.updated, &b.owner).cmp(&(a.updated, &a.owner)));
        out.truncate(MAX_ENTRIES);
    }
    out.sort_by(|a, b| a.owner.cmp(&b.owner));
    out
}

struct Discover;
#[contract]
impl ContractInterface for Discover {
    fn validate_state(
        params: Parameters<'static>,
        state: State<'static>,
        _related: RelatedContracts<'static>,
    ) -> ResultOf<ValidateResult> {
        let ok = scope(params.as_ref())
            .and_then(|_| {
                let d: Doc = parse(state.as_ref())?;
                require(d.entries.len() <= MAX_ENTRIES)?;
                let mut owners = BTreeSet::new();
                for e in &d.entries {
                    e.check()?;
                    require(owners.insert(&e.owner))?;
                }
                Ok(())
            })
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
        scope(params.as_ref())?;
        let cur: Doc = parse(state.as_ref())?;
        let mut map: BTreeMap<String, Entry> =
            cur.entries.into_iter().map(|e| (e.owner.clone(), e)).collect();
        for d in &data {
            let mut apply = |raw: &[u8]| -> ResultOf<()> {
                if raw.is_empty() {
                    return Ok(());
                }
                // Each update carries a `Doc` window (`{"entries":[...]}`); every
                // incoming entry is validated and merged, never trusted.
                let incoming: Doc = parse(raw)?;
                for e in incoming.entries {
                    e.check()?;
                    merge_entry(&mut map, e);
                }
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
        let out = Doc {
            entries: finalize(map.into_values().collect()),
        };
        require(bytes(&out)?.len() <= MAX_STATE)?;
        Ok(UpdateModification::valid(State::from(bytes(&out)?)))
    }
    fn summarize_state(
        _: Parameters<'static>,
        state: State<'static>,
    ) -> ResultOf<StateSummary<'static>> {
        let d: Doc = parse(state.as_ref())?;
        let rows: Vec<(&str, u64, &str)> = d
            .entries
            .iter()
            .map(|e| (e.owner.as_str(), e.updated, e.sig.as_str()))
            .collect();
        Ok(StateSummary::from(bytes(&rows)?))
    }
    fn get_state_delta(
        _: Parameters<'static>,
        state: State<'static>,
        summary: StateSummary<'static>,
    ) -> ResultOf<StateDelta<'static>> {
        let d: Doc = parse(state.as_ref())?;
        if let Ok(known) = parse::<Vec<(String, u64, String)>>(summary.as_ref()) {
            let same = known.len() == d.entries.len()
                && known
                    .iter()
                    .zip(&d.entries)
                    .all(|(k, e)| k.0 == e.owner && k.1 == e.updated && k.2 == e.sig);
            if same {
                return Ok(StateDelta::from(Vec::new()));
            }
        }
        Ok(StateDelta::from(bytes(&d)?))
    }
}

#[cfg(test)]
mod tests;
