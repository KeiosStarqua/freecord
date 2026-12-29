//! Native Freecord client: reads the local identity store and talks to the Freecord
//! contracts on the Freenet node over its WebSocket API. This mirrors the read path of
//! `packages/transport/src/native` (layout, members, legacy chat, v3 pages and journals)
//! and posts new messages to the channel's chat scope.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use freenet_stdlib::prelude::{ContractKey, Parameters};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::crypto::{self, Doc, Entry, Policy, Scope, entry_sig_value, scope, scope_json, sign};

const CONTRACTS_JSON: &str = include_str!("../../../packages/contract-artifacts/contracts.json");
const CACHE_TTL_MS: u64 = 2_000;
const ABSENT_TTL_MS: u64 = 30_000;

#[derive(Clone, Debug, Deserialize, Default)]
pub struct User {
    pub seed: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub public: Option<bool>,
    #[serde(default)]
    pub auth: Vec<String>,
    #[serde(default)]
    pub keys: BTreeMap<String, String>,
    #[serde(default)]
    pub past: BTreeMap<String, String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RoomInfo {
    pub owner_key: String,
    pub name: String,
}

#[derive(Clone, Debug, Default)]
pub struct Channel {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub topic: String,
    pub paged: bool,
}

#[derive(Clone, Debug)]
pub struct Message {
    pub id: String,
    pub key: String,
    pub channel: String,
    pub text: String,
    pub t: u64,
    pub rev: u64,
    pub edited: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Snapshot {
    pub room: String,
    pub name: String,
    pub channels: Vec<Channel>,
    pub members: BTreeMap<String, String>,
    pub messages: Vec<Message>,
    pub me: String,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn contract_hash_b58() -> &'static str {
    static HASH: OnceLock<String> = OnceLock::new();
    HASH.get_or_init(|| {
        let v: Value = serde_json::from_str(CONTRACTS_JSON).expect("contracts.json is valid");
        let hex_hash = v["current"].as_str().expect("contracts.json current hash");
        let bytes = hex::decode(hex_hash).expect("hex hash");
        bs58::encode(bytes).into_string()
    })
}

pub fn contract_key(s: &Scope) -> Result<ContractKey, String> {
    let params = serde_json::to_vec(s).map_err(|e| e.to_string())?;
    ContractKey::from_params(contract_hash_b58(), Parameters::from(params)).map_err(|e| e.to_string())
}

pub fn identity_dir(explicit: Option<PathBuf>) -> PathBuf {
    if let Some(dir) = explicit {
        return dir;
    }
    if let Some(home) = std::env::var_os("FREECORD_HOME") {
        return PathBuf::from(home);
    }
    let base = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join(".freecord").join("v2")
}

pub fn load_users(dir: &std::path::Path) -> HashMap<String, User> {
    let mut out = HashMap::new();
    let Ok(raw) = std::fs::read_to_string(dir.join("identity-v2.json")) else {
        return out;
    };
    let Ok(Value::Object(map)) = serde_json::from_str::<Value>(&raw) else {
        return out;
    };
    for (k, v) in map {
        if !crypto::is_key(&k) {
            continue;
        }
        if let Ok(user) = serde_json::from_value::<User>(v) {
            if crypto::is_key(&user.seed) || !user.seed.is_empty() {
                out.insert(k, user);
            }
        }
    }
    out
}

pub fn room_list(users: &HashMap<String, User>) -> Vec<RoomInfo> {
    let mut rooms: Vec<RoomInfo> = users
        .iter()
        .map(|(owner, u)| RoomInfo {
            owner_key: owner.clone(),
            name: u
                .name
                .clone()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| format!("Community {}", &owner[..owner.len().min(8)])),
        })
        .collect();
    rooms.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()).then(a.owner_key.cmp(&b.owner_key)));
    rooms
}

pub struct FreecordClient {
    node: crate::node::NodeClient,
    identity_dir: PathBuf,
    users: HashMap<String, User>,
    pub rooms: Vec<RoomInfo>,
    cache: HashMap<String, (Doc, u64)>,
    absent: HashMap<String, u64>,
}

impl FreecordClient {
    pub fn connect(authority: &str, identity_dir: PathBuf) -> Result<Self, String> {
        let node = crate::node::NodeClient::connect(authority)?;
        let users = load_users(&identity_dir);
        let rooms = room_list(&users);
        Ok(Self {
            node,
            identity_dir,
            users,
            rooms,
            cache: HashMap::new(),
            absent: HashMap::new(),
        })
    }

    pub fn reload_identity(&mut self) {
        self.users = load_users(&self.identity_dir);
        self.rooms = room_list(&self.users);
        self.cache.clear();
        self.absent.clear();
    }

    pub fn user(&self, room: &str) -> Result<User, String> {
        self.users
            .get(room)
            .cloned()
            .ok_or_else(|| "Unknown community in this profile".to_string())
    }

    fn get_doc_cached(&mut self, s: &Scope, force: bool) -> Result<Option<Doc>, String> {
        let id = s.join("/");
        let now = now_ms();
        if !force {
            if let Some((doc, at)) = self.cache.get(&id) {
                if now.saturating_sub(*at) < CACHE_TTL_MS {
                    return Ok(Some(doc.clone()));
                }
            }
            if self.absent.get(&id).is_some_and(|until| *until > now) {
                return Ok(None);
            }
        }
        let key = contract_key(s)?;
        let doc = self.node.get_doc(key)?;
        match &doc {
            Some(d) => {
                self.cache.insert(id.clone(), (d.clone(), now));
                self.absent.remove(&id);
            }
            None => {
                self.absent.insert(id, now + ABSENT_TTL_MS);
            }
        }
        Ok(doc)
    }

    fn policy_scope(s: &Scope) -> Scope {
        if (s[2] == "chat" || s[2] == "journal") && (s[3].starts_with("v3p-") || s[3].starts_with("v3j-")) {
            let rest = &s[3][4..];
            if let Some((_, channel)) = rest.split_once('-') {
                return scope(&s[1], "chat", channel);
            }
        }
        s.clone()
    }

    fn resolve_key(&self, user: &User, s: &Scope, p: &Policy) -> Result<String, String> {
        let ps = Self::policy_scope(s);
        if p.boxes.is_empty() {
            return user
                .keys
                .get(&p.epoch.to_string())
                .cloned()
                .ok_or_else(|| "This profile has no decryption key for the channel".to_string());
        }
        let who = crypto::pubkey(&user.seed)?;
        let boxed = p
            .boxes
            .get(&who)
            .ok_or_else(|| "This profile is not in the channel policy".to_string())?;
        let pair_key = crypto::pair(&user.seed, &ps[1], &ps[1])?;
        let aad = json!([scope_json(&ps), p.v, who]);
        let value = crypto::decrypt(&pair_key, boxed, &aad)?;
        value
            .as_str()
            .map(str::to_string)
            .ok_or_else(|| "Invalid channel key".to_string())
    }

    fn open_sealed(
        &self,
        user: &User,
        s: &Scope,
        p: &Policy,
        data: &str,
        who: &str,
        id: &str,
        op: &str,
        t: u64,
        rev: u64,
    ) -> Result<Option<Value>, String> {
        let arr: Vec<Value> = serde_json::from_str(data).map_err(|e| format!("Bad sealed row: {e}"))?;
        if arr.len() < 3 {
            return Ok(None);
        }
        let version = &arr[0];
        if version.as_str() == Some("pair") {
            return Ok(None);
        }
        if version.as_str() == Some("plain") {
            if user.public == Some(true) && p.boxes.is_empty() {
                return Ok(Some(arr[2].clone()));
            }
            return Ok(None);
        }
        let k = arr[1].as_str().unwrap_or("");
        let boxed = arr[2].as_str().ok_or("Bad sealed box")?;
        let mut keys = Vec::new();
        if k == p.sig {
            if let Ok(key) = self.resolve_key(user, s, p) {
                keys.push(key);
            }
        }
        if let Some(past) = user.past.get(k) {
            keys.push(past.clone());
        }
        let version_s = match version {
            Value::String(v) => v.clone(),
            Value::Number(n) => n.to_string(),
            _ => String::new(),
        };
        if let Some(key) = user.keys.get(&version_s) {
            keys.push(key.clone());
        }
        if let Some(key) = user.keys.get(&p.epoch.to_string()) {
            keys.push(key.clone());
        }
        if keys.is_empty() {
            if let Ok(key) = self.resolve_key(user, s, p) {
                keys.push(key);
            }
        }
        let aad = json!([scope_json(s), who, id, op, t, rev]);
        for key in keys {
            if let Ok(v) = crypto::decrypt(&key, boxed, &aad) {
                return Ok(Some(v));
            }
        }
        Ok(None)
    }

    fn open_data(&self, user: &User, s: &Scope, p: &Policy, e: &Entry) -> Result<Option<Value>, String> {
        if s[2] == "listing" {
            return serde_json::from_str(&e.data).map(Some).map_err(|e| e.to_string());
        }
        self.open_sealed(user, s, p, &e.data, &e.who, &e.id, &e.op, e.t, e.rev)
    }

    fn read_chain(
        &mut self,
        room: &str,
        kind: &str,
        prefix: &str,
        channel: &str,
        hint: Option<String>,
        root: &Policy,
        allow_probe: bool,
    ) -> Result<Vec<(String, Doc)>, String> {
        let slot_for = |n: u64| format!("{prefix}-{n}-{channel}");
        let fresh = |doc: &Doc| doc.p.v >= root.v && doc.p.epoch >= root.epoch;
        let mut last: Option<u64> = None;
        if let Some(h) = hint {
            if let Ok(n) = h.parse::<u64>() {
                let s = scope(room, kind, &slot_for(n));
                if let Some(d) = self.get_doc_cached(&s, true)? {
                    if fresh(&d) {
                        last = Some(n);
                    }
                }
            }
        }
        if last.is_none() && allow_probe {
            // Bounded discovery when a hint is missing: probe 0..=3, then extend only
            // while contracts exist. Missing contracts on a real node are slow, so
            // callers only allow this for channels flagged `paged`.
            for n in 0..=3u64 {
                let s = scope(room, kind, &slot_for(n));
                if let Some(d) = self.get_doc_cached(&s, true)? {
                    if fresh(&d) {
                        last = Some(n);
                    }
                }
            }
        }
        let Some(last) = last else {
            return Ok(Vec::new());
        };
        let mut out = Vec::new();
        for n in 0..=last {
            let slot = slot_for(n);
            let s = scope(room, kind, &slot);
            if let Some(d) = self.get_doc_cached(&s, true)? {
                if fresh(&d) {
                    out.push((slot, d));
                }
            }
        }
        Ok(out)
    }

    pub fn snapshot(&mut self, room: &str) -> Result<Snapshot, String> {
        let user = self.user(room)?;
        let me = crypto::pubkey(&user.seed)?;
        let room_name = self
            .rooms
            .iter()
            .find(|r| r.owner_key == room)
            .map(|r| r.name.clone())
            .unwrap_or_else(|| "Community".into());

        let guild_s = scope(room, "guild", "main");
        let guild_doc = self
            .get_doc_cached(&guild_s, false)?
            .ok_or_else(|| "Community not found on your Freenet node".to_string())?;
        let mut space = json!({
            "k": "space", "v": 0, "name": room_name,
            "channels": [{"id":"general","name":"general","type":"text","topic":"Open conversation","group":"Community"}],
            "hidden": [], "roles": [], "assign": {}
        });
        for e in &guild_doc.rows {
            if let Ok(Some(v)) = self.open_data(&user, &guild_s, &guild_doc.p, e) {
                if v["k"].as_str() == Some("space")
                    && v["v"].as_u64().unwrap_or(0) >= space["v"].as_u64().unwrap_or(0)
                {
                    space = v;
                }
            }
        }

        let mut hidden: HashSet<String> = space["hidden"]
            .as_array()
            .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        let mod_s = scope(room, "moderation", "main");
        if let Some(doc) = self.get_doc_cached(&mod_s, false)? {
            for e in &doc.rows {
                if let Ok(Some(v)) = self.open_data(&user, &mod_s, &doc.p, e) {
                    if v["hidden"].as_bool() == Some(true) {
                        if let Some(m) = v["message"].as_str() {
                            hidden.insert(m.to_string());
                        }
                    }
                }
            }
        }

        let my_role = space["assign"].get(&me).and_then(|v| v.as_str()).unwrap_or("");
        let mut channels = Vec::new();
        for c in space["channels"].as_array().cloned().unwrap_or_default() {
            let read = c["read"].as_str().map(str::to_string);
            if let Some(r) = &read {
                if me != room && r != my_role {
                    continue;
                }
            }
            let Some(id) = c["id"].as_str() else { continue };
            channels.push(Channel {
                id: id.to_string(),
                name: c["name"].as_str().unwrap_or(id).to_string(),
                kind: c["type"].as_str().unwrap_or("text").to_string(),
                topic: c["topic"].as_str().unwrap_or("").to_string(),
                paged: c["paged"].as_bool().unwrap_or(false),
            });
        }

        let mut members = BTreeMap::new();
        let members_s = scope(room, "members", "main");
        if let Some(doc) = self.get_doc_cached(&members_s, false)? {
            for e in &doc.rows {
                if let Ok(Some(v)) = self.open_data(&user, &members_s, &doc.p, e) {
                    if let Some(nick) = v["nickname"].as_str() {
                        members.insert(e.who.clone(), nick.to_string());
                    }
                }
            }
        }

        let mut messages: HashMap<String, Message> = HashMap::new();
        let mut journal_ops: Vec<JournalOp> = Vec::new();
        for ch in &channels {
            let root_s = scope(room, "chat", &ch.id);
            let Some(root_doc) = self.get_doc_cached(&root_s, false)? else {
                continue;
            };

            let activity_s = scope(room, "activity", &ch.id);
            let mut page_hint = None;
            let mut journal_hint = None;
            if let Some(doc) = self.get_doc_cached(&activity_s, false)? {
                for e in &doc.rows {
                    if let Ok(Some(v)) = self.open_data(&user, &activity_s, &doc.p, e) {
                        if v["channel"].as_str() == Some(ch.id.as_str()) {
                            match v["k"].as_str() {
                                Some("pagination") => page_hint = v["tailHint"].as_str().map(str::to_string),
                                Some("journal") => journal_hint = v["tailHint"].as_str().map(str::to_string),
                                _ => {}
                            }
                        }
                    }
                }
            }

            let pages = self.read_chain(room, "chat", "v3p", &ch.id, page_hint, &root_doc.p, ch.paged)?;
            let journals =
                self.read_chain(room, "journal", "v3j", &ch.id, journal_hint, &root_doc.p, false)?;

            collect_posts(self, &user, ch, &hidden, &root_s, &root_doc, &mut messages);
            for (slot, doc) in &pages {
                let s = scope(room, "chat", slot);
                collect_posts(self, &user, ch, &hidden, &s, doc, &mut messages);
            }

            for (slot, doc) in &journals {
                let s = scope(room, "journal", slot);
                for e in &doc.rows {
                    if e.op != "op" {
                        continue;
                    }
                    let Ok(env) = serde_json::from_str::<Value>(&e.data) else {
                        continue;
                    };
                    let (Some(op), Some(id), Some(data)) =
                        (env["op"].as_str(), env["id"].as_str(), env["data"].as_str())
                    else {
                        continue;
                    };
                    let Ok(Some(payload)) =
                        self.open_sealed(&user, &s, &doc.p, data, &e.who, &e.id, "op", e.t, e.rev)
                    else {
                        continue;
                    };
                    journal_ops.push(JournalOp {
                        who: e.who.clone(),
                        t: e.t,
                        rev: e.rev,
                        op: op.to_string(),
                        id: id.to_string(),
                        payload,
                    });
                }
            }
        }

        journal_ops.sort_by(|a, b| {
            (a.t, a.rev, &a.who, &a.id).cmp(&(b.t, b.rev, &b.who, &b.id))
        });
        let mut journal_only: HashSet<String> = HashSet::new();
        for op in journal_ops {
            let logical = format!("{}.{}", op.who, op.id);
            match op.op.as_str() {
                "post" => {
                    if messages.contains_key(&logical) || hidden.contains(&logical) {
                        continue;
                    }
                    let Some(text) = op.payload["text"].as_str() else { continue };
                    let channel = op.payload["c"].as_str().unwrap_or("");
                    if !channels.iter().any(|c| c.id == channel) {
                        continue;
                    }
                    messages.insert(
                        logical.clone(),
                        Message {
                            id: logical.clone(),
                            key: op.who,
                            channel: channel.to_string(),
                            text: text.to_string(),
                            t: op.t,
                            rev: op.rev,
                            edited: op.payload["edited"].as_bool().unwrap_or(false),
                        },
                    );
                    journal_only.insert(logical);
                }
                "edit" => {
                    if journal_only.contains(&logical) {
                        if let (Some(m), Some(text)) = (messages.get_mut(&logical), op.payload["text"].as_str()) {
                            m.text = text.to_string();
                            m.edited = true;
                        }
                    }
                }
                "delete" => {
                    if journal_only.contains(&logical) {
                        messages.remove(&logical);
                    }
                }
                _ => {}
            }
        }

        let mut messages: Vec<Message> = messages.into_values().collect();
        messages.sort_by(|a, b| a.t.cmp(&b.t).then_with(|| a.id.cmp(&b.id)));

        Ok(Snapshot {
            room: room.to_string(),
            name: space["name"].as_str().unwrap_or(&room_name).to_string(),
            channels,
            members,
            messages,
            me,
        })
    }

    pub fn send(&mut self, room: &str, channel: &str, text: &str) -> Result<(), String> {
        let text = text.trim();
        if text.is_empty() {
            return Err("Message is empty".into());
        }
        if text.len() > 60_000 {
            return Err("Message too long".into());
        }
        let user = self.user(room)?;
        let s = scope(room, "chat", channel);
        let doc = self
            .get_doc_cached(&s, true)?
            .ok_or_else(|| "Channel storage is unavailable".to_string())?;
        let p = doc.p.clone();
        let who = crypto::pubkey(&user.seed)?;
        let id = crypto::new_id();
        let t = now_ms();
        let rev = t;
        let obj = json!({"k": "post", "c": channel, "text": text, "parent": Value::Null});
        let data = if user.public == Some(true) && p.boxes.is_empty() {
            serde_json::to_string(&json!(["plain", p.sig, obj])).map_err(|e| e.to_string())?
        } else {
            let key = self.resolve_key(&user, &s, &p)?;
            let aad = json!([scope_json(&s), who, id, "post", t, rev]);
            let boxed = crypto::encrypt(&key, &obj, &aad)?;
            serde_json::to_string(&json!([p.epoch, p.sig, boxed])).map_err(|e| e.to_string())?
        };
        let auth = user.auth.clone();
        let sig_value = entry_sig_value(&s, &p.sig, &who, &id, "post", t, rev, &data, &auth);
        let sig = sign(&user.seed, &sig_value)?;
        let entry = Entry {
            who,
            id,
            op: "post".into(),
            t,
            rev,
            data,
            auth,
            policy: p.sig.clone(),
            sig,
        };
        let key = contract_key(&s)?;
        let delta = json!({"p": p, "rows": [entry]});
        let result = self.node.update_doc(key, &delta);
        self.cache.clear();
        self.absent.clear();
        result
    }

}

struct JournalOp {
    who: String,
    t: u64,
    rev: u64,
    op: String,
    id: String,
    payload: Value,
}

fn collect_posts(
    client: &FreecordClient,
    user: &User,
    ch: &Channel,
    hidden: &HashSet<String>,
    s: &Scope,
    doc: &Doc,
    messages: &mut HashMap<String, Message>,
) {
    for e in &doc.rows {
        if e.op != "post" {
            continue;
        }
        let Ok(Some(v)) = client.open_data(user, s, &doc.p, e) else {
            continue;
        };
        if v["k"].as_str() != Some("post") {
            continue;
        }
        if let Some(c) = v["c"].as_str() {
            if c != ch.id {
                continue;
            }
        }
        let Some(text) = v["text"].as_str() else { continue };
        let id = format!("{}.{}", e.who, e.id);
        if hidden.contains(&id) {
            continue;
        }
        let msg = Message {
            id: id.clone(),
            key: e.who.clone(),
            channel: ch.id.clone(),
            text: text.to_string(),
            t: e.t,
            rev: e.rev,
            edited: v["edited"].as_bool().unwrap_or(false),
        };
        let newer = messages.get(&id).is_none_or(|old| (msg.rev, msg.t) > (old.rev, old.t));
        if newer {
            messages.insert(id, msg);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn live_snapshot_and_send_against_the_local_node() {
        if std::env::var("FREECORD_LIVE_TEST").is_err() {
            return;
        }
        let dir = identity_dir(None);
        let mut client = FreecordClient::connect(crate::node::DEFAULT_AUTHORITY, dir).expect("connect");
        assert!(!client.rooms.is_empty(), "expected a community in the profile");
        let room = client.rooms[0].owner_key.clone();
        let snapshot = client.snapshot(&room).expect("snapshot");
        assert!(!snapshot.channels.is_empty(), "expected channels");
        assert!(!snapshot.me.is_empty());
        let channel = if snapshot.channels.iter().any(|c| c.id == "general") {
            "general".to_string()
        } else {
            snapshot.channels[0].id.clone()
        };
        let before = snapshot.messages.len();
        let marker = format!("hello from the Rune desktop test {}", crate::crypto::new_id());
        client.send(&room, &channel, &marker).expect("send");
        let mut after = None;
        for _ in 0..10 {
            let snap = client.snapshot(&room).expect("snapshot after send");
            if snap.messages.iter().any(|m| m.text == marker) {
                after = Some(snap);
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
        let after = after.expect("sent message appears in the snapshot");
        assert!(after.messages.len() > before);
    }
}
