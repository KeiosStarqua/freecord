//! Native Freecord state machine. Each instance has a distinct immutable scope
//! (protocol, community owner, family, channel). All input is untrusted.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_compact::{PublicKey, Signature};
use freenet_stdlib::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

type ResultOf<T> = Result<T, ContractError>;
type Scope = (String, String, String, String);
const MAX_STATE: usize = 6_000_000;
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
fn id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.bytes()
            .all(|x| x.is_ascii_alphanumeric() || x == b'_' || x == b'-')
}
fn verify<T: Serialize>(key: &str, obj: &T, sig: &str) -> ResultOf<()> {
    require(key.len() == 43 && sig.len() == 86)?;
    let bad = || ContractError::InvalidUpdate;
    let k = PublicKey::from_slice(&B64.decode(key).map_err(|_| bad())?).map_err(|_| bad())?;
    let s = Signature::from_slice(&B64.decode(sig).map_err(|_| bad())?).map_err(|_| bad())?;
    k.verify(bytes(obj)?, &s).map_err(|_| bad())
}
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Policy {
    v: u64,
    epoch: u64,
    write: Vec<String>,
    deny: Vec<String>,
    carry: Vec<String>,
    boxes: BTreeMap<String, String>,
    sig: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Entry {
    who: String,
    id: String,
    op: String,
    t: u64,
    rev: u64,
    data: String,
    auth: Vec<String>,
    policy: String,
    sig: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
struct Doc {
    p: Policy,
    rows: Vec<Entry>,
}
fn max_rows(kind: &str) -> usize {
    match kind {
        "guild" | "listing" => 1,
        "members" | "calls" | "presence" | "requests" | "admissions" => 256,
        "files" => 80,
        "signals" => 96,
        "social" | "audit" | "events" | "activity" | "reports" | "moderation" => 512,
        "chat" | "votes" | "dm" => 2048,
        _ => 0,
    }
}
fn scope(p: &[u8]) -> ResultOf<Scope> {
    let s: Scope = parse(p)?;
    let global = matches!(
        s.2.as_str(),
        "guild"
            | "members"
            | "audit"
            | "dm"
            | "social"
            | "signals"
            | "presence"
            | "requests"
            | "admissions"
            | "listing"
            | "reports"
            | "moderation"
    );
    require(global == (s.3 == "main"))?;
    require(s.0 == "freecord.v2" && s.1.len() == 43 && id(&s.1) && max_rows(&s.2) > 0 && id(&s.3))?;
    Ok(s)
}
impl Policy {
    fn check(&self, s: &Scope) -> ResultOf<()> {
        require(
            self.v > 0
                && self.v <= MAX_COUNTER
                && self.epoch <= MAX_COUNTER
                && self.write.len() <= 256
                && self.deny.len() <= 1024
                && self.carry.len() <= max_rows(&s.2)
                && self.boxes.len() <= 256,
        )?;
        verify(
            &s.1,
            &(
                "policy",
                s,
                self.v,
                self.epoch,
                &self.write,
                &self.deny,
                &self.carry,
                &self.boxes,
            ),
            &self.sig,
        )
    }
}
impl Entry {
    fn check(
        &self,
        s: &Scope,
        p: &Policy,
        keep: &BTreeSet<&str>,
        certs: &mut BTreeSet<(String, Vec<String>)>,
    ) -> ResultOf<()> {
        require(
            self.who.len() == 43
                && id(&self.who)
                && id(&self.id)
                && self.t <= 8_640_000_000_000_000
                && self.rev <= MAX_COUNTER
                && self.data.len() <= 100000
                && self.policy.len() == 86,
        )?;
        let owner = self.who == s.1;
        let op = self.op.as_str();
        require(match s.2.as_str() {
            "guild" => owner && op == "space" && self.id == "space",
            "listing" => owner && op == "listing" && self.id == "listing",
            "audit" => owner && op == "audit",
            "reports" => op == "report" && self.data.len() <= 8192,
            "moderation" => op == "hide" && self.data.len() <= 2048,
            "members" => op == "profile" && self.id == "profile",
            "presence" => op == "presence" && self.id == "presence",
            "requests" => op == "apply" && self.id == "apply" && self.data.len() <= 4096,
            "admissions" => owner && op == "decision" && self.data.len() <= 4096,
            "chat" => matches!(op, "post" | "reaction" | "delete"),
            "files" => op == "part",
            "events" => matches!(op, "event" | "poll" | "delete"),
            "votes" => op == "vote" && self.data.len() <= 2048,
            "calls" => op == "call" && self.id == "call",
            "signals" => op == "rtc" && self.data.len() < 40000,
            "dm" => matches!(op, "dm" | "purge" | "invite"),
            "social" => op == "friend",
            "activity" => matches!(op, "move" | "score"),
            _ => false,
        })?;
        if owner || s.2 == "requests" {
            require(self.auth.is_empty())?;
        } else {
            require(self.auth.len() == 3)?;
            if certs.insert((self.who.clone(), self.auth.clone())) {
                let tag = if self.who == self.auth[0] {
                    "admit"
                } else {
                    "invite"
                };
                verify(&s.1, &(tag, &s.1, &self.auth[0]), &self.auth[1])?;
                verify(&self.auth[0], &("join", &s.1, &self.who), &self.auth[2])?;
            }
        }
        if self.policy != p.sig {
            require(keep.contains(self.sig.as_str()))?;
        } else if !owner {
            require(
                !p.deny.contains(&self.who)
                    && !self.auth.first().is_some_and(|v| p.deny.contains(v)),
            )?;
            require(p.write.iter().any(|x| x == "*" || x == &self.who))?;
        }
        verify(
            &self.who,
            &(
                "entry",
                s,
                &self.policy,
                &self.who,
                &self.id,
                &self.op,
                self.t,
                self.rev,
                &self.data,
                &self.auth,
            ),
            &self.sig,
        )
    }
}
impl Doc {
    fn check(&self, s: &Scope) -> ResultOf<()> {
        self.p.check(s)?;
        require(self.rows.len() <= max_rows(&s.2))?;
        let keep = self.p.carry.iter().map(|x| x.as_str()).collect();
        let mut certs = BTreeSet::new();
        let mut keys = BTreeSet::new();
        for r in &self.rows {
            require(keys.insert((&r.who, &r.id)))?;
            r.check(s, &self.p, &keep, &mut certs)?;
        }
        Ok(())
    }
}
// Authorization snapshots supersede older policies. Only rows explicitly
// carried by signature can survive an epoch change. The old signature cannot
// authorize a changed body. Version, then signature, breaks concurrent ties.
fn merge(a: Doc, b: Doc, s: &Scope) -> ResultOf<Doc> {
    let p = if (a.p.v, &a.p.sig) >= (b.p.v, &b.p.sig) {
        a.p
    } else {
        b.p
    };
    let carry: BTreeSet<&str> = p.carry.iter().map(String::as_str).collect();
    let mut map: BTreeMap<(String, String), Entry> = BTreeMap::new();
    for r in a.rows.into_iter().chain(b.rows) {
        if r.policy != p.sig && !carry.contains(r.sig.as_str()) {
            continue;
        }
        let k = (r.who.clone(), r.id.clone());
        if map.get(&k).is_some_and(|old| {
            (old.policy == p.sig, old.rev, &old.sig) >= (r.policy == p.sig, r.rev, &r.sig)
        }) {
            continue;
        }
        map.insert(k, r);
    }
    let rows: Vec<_> = map.into_values().collect();
    require(rows.len() <= max_rows(&s.2))?;
    let out = Doc { p, rows };
    require(bytes(&out)?.len() <= MAX_STATE)?;
    Ok(out)
}
struct Freecord;
#[contract]
impl ContractInterface for Freecord {
    fn validate_state(
        params: Parameters<'static>,
        state: State<'static>,
        _related: RelatedContracts<'static>,
    ) -> ResultOf<ValidateResult> {
        let ok = scope(params.as_ref())
            .and_then(|s| parse::<Doc>(state.as_ref())?.check(&s))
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
        let s = scope(params.as_ref())?;
        let mut doc: Doc = parse(state.as_ref())?;
        for d in &data {
            let mut apply = |raw: &[u8]| -> ResultOf<()> {
                if raw.is_empty() {
                    return Ok(());
                }
                let other: Doc = parse(raw)?;
                other.check(&s)?;
                doc = merge(doc.clone(), other, &s)?;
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
        Ok(UpdateModification::valid(State::from(bytes(&doc)?)))
    }
    fn summarize_state(
        _: Parameters<'static>,
        state: State<'static>,
    ) -> ResultOf<StateSummary<'static>> {
        let d: Doc = parse(state.as_ref())?;
        Ok(StateSummary::from(bytes(&(
            &d.p.sig,
            d.rows.iter().map(|r| &r.sig).collect::<Vec<_>>(),
        ))?))
    }
    fn get_state_delta(
        _: Parameters<'static>,
        state: State<'static>,
        summary: StateSummary<'static>,
    ) -> ResultOf<StateDelta<'static>> {
        let mut d: Doc = parse(state.as_ref())?;
        if let Ok((p, known)) = parse::<(String, BTreeSet<String>)>(summary.as_ref()) {
            if p == d.p.sig {
                d.rows.retain(|r| !known.contains(&r.sig));
                if d.rows.is_empty() {
                    return Ok(StateDelta::from(Vec::new()));
                }
            }
        }
        Ok(StateDelta::from(bytes(&d)?))
    }
}

#[cfg(test)]
mod tests;
