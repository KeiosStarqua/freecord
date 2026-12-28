//! Kinds for the content domain (v0.4): threads, forum, large-file
//! attachments, content-addressed blobs, long-term archive, custom emoji,
//! sticker packs and a soundboard. Every `Entry.data` here is an untrusted
//! JSON string; hooks parse it with strict typed structs and fail closed.
use super::Spec;
use crate::{id, require, Entry, ResultOf, Scope};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use freenet_stdlib::prelude::ContractError;
use serde::Deserialize;

/// Parse an untrusted `Entry.data` string into a strict struct. Unknown
/// fields, wrong types and missing required fields all fail closed.
fn parse_data<T: serde::de::DeserializeOwned>(data: &str) -> ResultOf<T> {
    serde_json::from_str::<T>(data).map_err(|_| ContractError::InvalidUpdate)
}

/// Non-empty, length-bounded string with no control characters.
fn plain(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && s.chars().all(|c| !c.is_control())
}

/// A 43-char base64url-encoded ed25519 public key.
fn key(s: &str) -> bool {
    s.len() == 43 && id(s)
}

/// A 64-char hexadecimal digest (sha256).
fn hex64(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Emoji shortcode: `[a-z0-9_]{2,32}`.
fn shortcode(s: &str) -> bool {
    (2..=32).contains(&s.len())
        && s
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

fn opt_id(o: &Option<String>) -> bool {
    o.as_deref().is_some_and(id)
}
fn opt_plain(o: &Option<String>, max: usize) -> bool {
    o.as_deref().is_some_and(|s| plain(s, max))
}

// ---------------------------------------------------------------------------
// Self-contained SHA-256. Needed so `blob` can really be content-addressed
// (id == hash of the chunk) without pulling in a new dependency.
// ---------------------------------------------------------------------------
const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

fn sha256(msg: &[u8]) -> [u8; 32] {
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    let bitlen = (msg.len() as u64).wrapping_mul(8);
    let mut data = msg.to_vec();
    data.push(0x80);
    while data.len() % 64 != 56 {
        data.push(0);
    }
    data.extend_from_slice(&bitlen.to_be_bytes());
    for chunk in data.chunks(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[4 * i],
                chunk[4 * i + 1],
                chunk[4 * i + 2],
                chunk[4 * i + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh) =
            (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    let mut out = [0u8; 32];
    for (i, v) in h.iter().enumerate() {
        out[4 * i..4 * i + 4].copy_from_slice(&v.to_be_bytes());
    }
    out
}

const HEX: &[u8; 16] = b"0123456789abcdef";
fn hex_of(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        s.push(HEX[(b >> 4) as usize] as char);
        s.push(HEX[(b & 0xf) as usize] as char);
    }
    s
}

// ---------------------------------------------------------------------------
// threads: per-channel thread registry.
// ---------------------------------------------------------------------------
/// Auto-archive whitelist, minutes (0 = never).
const AUTO_ARCHIVE: &[u64] = &[0, 60, 1440, 10080, 43200];
const MAX_THREAD_MEMBERS: u64 = 64;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ThreadData {
    name: Option<String>,
    parent: Option<String>,
    visibility: Option<String>,
    creator: Option<String>,
    auto_archive: Option<u64>,
    archived: Option<bool>,
    locked: Option<bool>,
    members: Option<Vec<String>>,
    members_cap: Option<u64>,
}

fn check_members(m: &[String]) -> ResultOf<()> {
    require(m.len() as u64 <= MAX_THREAD_MEMBERS && m.iter().all(|x| key(x)))
}

fn threads_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: ThreadData = parse_data(&e.data)?;
    match e.op.as_str() {
        "create" => {
            require(opt_plain(&d.name, 100))?;
            require(d.visibility.as_deref().is_some_and(|v| v == "public" || v == "private"))?;
            require(d.creator.as_deref().is_some_and(key))?;
            require(d.archived.is_none() && d.locked.is_none())?;
            if let Some(p) = &d.parent {
                require(id(p))?;
            }
            if let Some(a) = d.auto_archive {
                require(AUTO_ARCHIVE.contains(&a))?;
            }
            if let Some(m) = &d.members {
                check_members(m)?;
            }
            if let Some(c) = d.members_cap {
                require(c <= MAX_THREAD_MEMBERS)?;
                if let Some(m) = &d.members {
                    require(m.len() as u64 <= c)?;
                }
            }
        }
        "update" => {
            require(d.creator.is_none() && d.parent.is_none())?;
            require(d.archived.is_none() && d.locked.is_none() && d.members.is_none())?;
            if let Some(n) = &d.name {
                require(plain(n, 100))?;
            }
            if let Some(v) = &d.visibility {
                require(v == "public" || v == "private")?;
            }
            if let Some(a) = d.auto_archive {
                require(AUTO_ARCHIVE.contains(&a))?;
            }
            if let Some(c) = d.members_cap {
                require(c <= MAX_THREAD_MEMBERS)?;
            }
        }
        "archive" => {
            require(d.archived == Some(true))?;
            require(
                d.name.is_none()
                    && d.parent.is_none()
                    && d.visibility.is_none()
                    && d.creator.is_none()
                    && d.auto_archive.is_none()
                    && d.locked.is_none()
                    && d.members.is_none()
                    && d.members_cap.is_none(),
            )?;
        }
        "lock" => {
            require(d.locked.is_some())?;
            require(
                d.name.is_none()
                    && d.parent.is_none()
                    && d.visibility.is_none()
                    && d.creator.is_none()
                    && d.auto_archive.is_none()
                    && d.archived.is_none()
                    && d.members.is_none()
                    && d.members_cap.is_none(),
            )?;
        }
        "join" | "leave" => {
            require(d.members.as_deref().is_some_and(|m| check_members(m).is_ok()))?;
            require(
                d.name.is_none()
                    && d.parent.is_none()
                    && d.visibility.is_none()
                    && d.creator.is_none()
                    && d.auto_archive.is_none()
                    && d.archived.is_none()
                    && d.locked.is_none()
                    && d.members_cap.is_none(),
            )?;
        }
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// forum: per-channel forum metadata (tag definitions + per-post meta).
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Tag {
    name: String,
    emoji: String,
    #[allow(dead_code)] // schema field read by the client, not this contract
    moderated: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ForumData {
    tags: Option<Vec<Tag>>,
    sort: Option<String>,
    layout: Option<String>,
    post: Option<String>,
    post_tags: Option<Vec<String>>,
    pinned: Option<bool>,
    locked: Option<bool>,
}

fn forum_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: ForumData = parse_data(&e.data)?;
    match e.op.as_str() {
        "tag_def" => {
            require(d.post.is_none() && d.post_tags.is_none() && d.pinned.is_none() && d.locked.is_none())?;
            if let Some(tags) = &d.tags {
                require(tags.len() <= 20)?;
                for t in tags {
                    require(plain(&t.name, 32) && plain(&t.emoji, 16))?;
                }
            }
            if let Some(s) = &d.sort {
                require(matches!(s.as_str(), "latest" | "created" | "top"))?;
            }
            if let Some(l) = &d.layout {
                require(matches!(l.as_str(), "list" | "gallery"))?;
            }
        }
        "post_meta" => {
            require(opt_id(&d.post))?;
            require(
                d.tags.is_none()
                    && d.sort.is_none()
                    && d.layout.is_none()
                    && d.pinned.is_none()
                    && d.locked.is_none(),
            )?;
            if let Some(pt) = &d.post_tags {
                require(pt.len() <= 20 && pt.iter().all(|t| plain(t, 32)))?;
            }
        }
        "pin" => {
            require(opt_id(&d.post) && d.pinned.is_some())?;
            require(
                d.tags.is_none()
                    && d.sort.is_none()
                    && d.layout.is_none()
                    && d.post_tags.is_none()
                    && d.locked.is_none(),
            )?;
        }
        "lock" => {
            require(opt_id(&d.post) && d.locked.is_some())?;
            require(
                d.tags.is_none()
                    && d.sort.is_none()
                    && d.layout.is_none()
                    && d.post_tags.is_none()
                    && d.pinned.is_none(),
            )?;
        }
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// attachments: metadata for large files uploaded as content-addressed blobs.
// ---------------------------------------------------------------------------
const MIME_OK: &[&str] = &[
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "audio/mp4",
    "video/mp4",
    "video/webm",
    "application/pdf",
    "text/plain",
    "application/zip",
    "application/octet-stream",
];
// shortcut: a single attachment entry lists at most 256 chunk ids so the blob
// list fits in `data_max`; files beyond ~16MB (256 x 64KiB chunks) need a
// manifest blob referenced instead. `size` still allows the declared 2^40.
const MAX_CHUNKS: u64 = 256;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AttachData {
    file: Option<String>,
    name: Option<String>,
    mime: Option<String>,
    size: Option<u64>,
    sha256: Option<String>,
    chunk_size: Option<u64>,
    chunk_count: Option<u64>,
    blobs: Option<Vec<String>>,
    key: Option<String>,
    state: Option<String>,
}

fn attachments_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: AttachData = parse_data(&e.data)?;
    require(opt_id(&d.file))?;
    match e.op.as_str() {
        "declare" => {
            require(d.state.is_none() || d.state.as_deref() == Some("declare"))?;
            require(opt_plain(&d.name, 255))?;
            require(!d.name.as_deref().is_some_and(|n| n.contains('/') || n.contains('\\')))?;
            require(d.mime.as_deref().is_some_and(|m| MIME_OK.contains(&m)))?;
            require(d.size.is_some_and(|s| s <= 1 << 40))?;
            require(d.sha256.as_deref().is_some_and(hex64))?;
            require(d.chunk_size.is_some_and(|c| (1..=64000).contains(&c)))?;
            require(d.chunk_count.is_some_and(|c| (1..=MAX_CHUNKS).contains(&c)))?;
            if let Some(k) = &d.key {
                require(id(k))?;
            }
            if let Some(b) = &d.blobs {
                require(b.len() as u64 <= MAX_CHUNKS && b.iter().all(|x| hex64(x)))?;
                require(d.chunk_count.is_some_and(|n| b.len() as u64 <= n))?;
            }
        }
        "complete" => {
            require(d.state.as_deref() == Some("complete"))?;
            require(d.chunk_count.is_some_and(|c| (1..=MAX_CHUNKS).contains(&c)))?;
            let blobs = d.blobs.as_deref().unwrap_or(&[]);
            require(!blobs.is_empty() && d.chunk_count.is_some_and(|n| blobs.len() as u64 == n))?;
            require(blobs.iter().all(|x| hex64(x)))?;
            require(
                d.name.is_none()
                    && d.mime.is_none()
                    && d.size.is_none()
                    && d.sha256.is_none()
                    && d.chunk_size.is_none()
                    && d.key.is_none(),
            )?;
        }
        "abort" => {
            require(d.state.as_deref() == Some("abort"))?;
            require(
                d.name.is_none()
                    && d.mime.is_none()
                    && d.size.is_none()
                    && d.sha256.is_none()
                    && d.chunk_size.is_none()
                    && d.chunk_count.is_none()
                    && d.blobs.is_none()
                    && d.key.is_none(),
            )?;
        }
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// blob: content-addressed chunk storage. The entry id IS the sha256 of the
// decoded chunk, enforced here so the store is genuinely addressable.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BlobData {
    data: String,
}

fn blob_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: BlobData = parse_data(&e.data)?;
    require(hex64(&e.id))?;
    let raw = B64.decode(d.data.as_bytes()).map_err(|_| ContractError::InvalidUpdate)?;
    require(!raw.is_empty() && raw.len() <= 64000)?;
    require(e.id == hex_of(&sha256(&raw)))?;
    Ok(())
}

// ---------------------------------------------------------------------------
// archive: owner-only long-term history checkpoints that survive the rolling
// window. Checkpoints chain via `prev` so the head is always traceable.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ArchiveData {
    from_t: u64,
    to_t: u64,
    count: u64,
    root: String,
    blobs: Vec<String>,
    prev: Option<String>,
}

fn archive_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: ArchiveData = parse_data(&e.data)?;
    require(d.from_t <= d.to_t && d.to_t <= 8_640_000_000_000_000)?;
    require((1..=100_000).contains(&d.count))?;
    require(hex64(&d.root))?;
    require(d.blobs.len() <= 32 && d.blobs.iter().all(|b| hex64(b)))?;
    if let Some(p) = &d.prev {
        require(id(p))?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// emoji: owner-curated custom emoji. Image is a blob id (safe raster data),
// never a URL/SVG/JS source.
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EmojiData {
    shortcode: Option<String>,
    image: Option<String>,
    #[allow(dead_code)] // schema field read by the client, not this contract
    animated: Option<bool>,
    roles: Option<Vec<String>>,
    #[allow(dead_code)] // schema field read by the client, not this contract
    cross_server: Option<bool>,
}

fn emoji_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: EmojiData = parse_data(&e.data)?;
    match e.op.as_str() {
        "add" => {
            require(d.shortcode.as_deref().is_some_and(shortcode))?;
            require(d.image.as_deref().is_some_and(hex64))?;
            if let Some(r) = &d.roles {
                require(r.len() <= 32 && r.iter().all(|x| id(x)))?;
            }
        }
        "remove" => {
            require(d.shortcode.as_deref().is_some_and(shortcode))?;
            require(d.image.is_none() && d.roles.is_none())?;
        }
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// stickers: owner-curated sticker packs. `lottie` blobs are opaque here, so
// script-free rendering must be enforced client-side (we only see a blob id).
// ---------------------------------------------------------------------------
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Sticker {
    name: String,
    tags: Vec<String>,
    format: String,
    blob: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StickersData {
    name: Option<String>,
    stickers: Option<Vec<Sticker>>,
}

fn sticker_ok(s: &Sticker) -> bool {
    plain(&s.name, 64)
        && s.tags.len() <= 16
        && s.tags.iter().all(|t| plain(t, 32))
        && matches!(s.format.as_str(), "png" | "apng" | "lottie")
        && hex64(&s.blob)
}

fn stickers_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: StickersData = parse_data(&e.data)?;
    match e.op.as_str() {
        "set" => {
            require(opt_plain(&d.name, 64))?;
            require(d.stickers.as_deref().is_some_and(|s| s.len() <= 60 && s.iter().all(sticker_ok)))?;
        }
        "remove" => {
            if let Some(n) = &d.name {
                require(plain(n, 64))?;
            }
            require(d.stickers.is_none())?;
        }
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// soundboard: member-curated sound library.
// ---------------------------------------------------------------------------
const SOUND_DURATION_MS_MAX: u64 = 600_000; // 10 minutes
const SOUND_SIZE_MAX: u64 = 32_000_000; // 32 MB

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SoundData {
    name: Option<String>,
    emoji: Option<String>,
    volume: Option<u64>,
    blob: Option<String>,
    duration_ms: Option<u64>,
    size: Option<u64>,
    uploader: Option<String>,
}

fn soundboard_hook(e: &Entry, _s: &Scope) -> ResultOf<()> {
    let d: SoundData = parse_data(&e.data)?;
    if let Some(n) = &d.name {
        require(plain(n, 64))?;
    }
    if let Some(m) = &d.emoji {
        require(plain(m, 16))?;
    }
    if let Some(v) = d.volume {
        require(v <= 100)?;
    }
    if let Some(b) = &d.blob {
        require(hex64(b))?;
    }
    if let Some(ms) = d.duration_ms {
        require(ms <= SOUND_DURATION_MS_MAX)?;
    }
    if let Some(sz) = d.size {
        require(sz <= SOUND_SIZE_MAX)?;
    }
    if let Some(u) = &d.uploader {
        require(key(u))?;
    }
    match e.op.as_str() {
        "add" => {
            require(
                d.name.is_some()
                    && d.emoji.is_some()
                    && d.volume.is_some()
                    && d.blob.is_some()
                    && d.duration_ms.is_some()
                    && d.size.is_some(),
            )?;
            require(d.uploader.as_deref() == Some(e.who.as_str()))?;
        }
        "update" => {
            require(d.name.is_some() && d.uploader.is_none())?;
        }
        "remove" => {
            require(d.name.is_some())?;
            require(
                d.emoji.is_none()
                    && d.volume.is_none()
                    && d.blob.is_none()
                    && d.duration_ms.is_none()
                    && d.size.is_none()
                    && d.uploader.is_none(),
            )?;
        }
        _ => return Err(ContractError::InvalidUpdate),
    }
    Ok(())
}

pub const SPECS: &[Spec] = &[
    // 256 threads/channel, ~8KB each (member list) -> ~2MB worst case.
    Spec {
        name: "threads",
        rows: 256,
        global: false,
        owner_only: false, // members open and run threads; policy.write gates writes
        ops: &["create", "update", "archive", "lock", "join", "leave"],
        data_max: 8192,
        hook: Some(threads_hook),
        ..Spec::BASE
    },
    // 512 rows/channel (config + per-post meta), ~4KB each -> ~2MB worst case.
    Spec {
        name: "forum",
        rows: 512,
        global: false,
        owner_only: false, // members post/pin/lock; moderation is policy.write's job
        ops: &["tag_def", "post_meta", "pin", "lock"],
        data_max: 4096,
        hook: Some(forum_hook),
        ..Spec::BASE
    },
    // 64 large-file uploads/channel, ~32KB metadata each -> ~2MB worst case.
    Spec {
        name: "attachments",
        rows: 64,
        global: false,
        owner_only: false, // members upload files
        ops: &["declare", "complete", "abort"],
        data_max: 32768,
        hook: Some(attachments_hook),
        ..Spec::BASE
    },
    // Content-addressed chunks, one global store for dedup; 64 x ~64KB chunks
    // ~= 4-5.6MB against the 6MB state cap (the chunk bytes, not metadata, dominate).
    Spec {
        name: "blob",
        rows: 64,
        global: true,
        owner_only: false, // any member may upload a chunk
        ops: &["chunk"],
        data_max: 88000,
        hook: Some(blob_hook),
        ..Spec::BASE
    },
    // 512 checkpoints/community, ~4KB each -> ~2MB worst case.
    Spec {
        name: "archive",
        rows: 512,
        global: true,
        owner_only: true, // only the owner may checkpoint the community history
        ops: &["checkpoint"],
        data_max: 4096,
        hook: Some(archive_hook),
        ..Spec::BASE
    },
    // 256 custom emoji/community, ~8KB each -> ~2MB worst case.
    Spec {
        name: "emoji",
        rows: 256,
        global: true,
        owner_only: true, // emoji curation is an owner privilege
        ops: &["add", "remove"],
        data_max: 8192,
        hook: Some(emoji_hook),
        ..Spec::BASE
    },
    // 32 sticker packs/community, ~45KB each -> ~1.4MB worst case.
    Spec {
        name: "stickers",
        rows: 32,
        global: true,
        owner_only: true, // packs are curated by the owner
        ops: &["set", "remove"],
        data_max: 45000,
        hook: Some(stickers_hook),
        ..Spec::BASE
    },
    // 256 sounds/community, ~2KB each -> ~0.5MB worst case.
    Spec {
        name: "soundboard",
        rows: 256,
        global: true,
        owner_only: false, // members contribute sounds; uploader is recorded
        ops: &["add", "remove", "update"],
        data_max: 2048,
        hook: Some(soundboard_hook),
        ..Spec::BASE
    },
];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Entry, Scope};

    fn scope(kind: &str) -> Scope {
        (
            "freecord.v2".into(),
            "K".repeat(43),
            kind.into(),
            "general".into(),
        )
    }

    fn entry(who: &str, id: &str, op: &str, data: &str) -> Entry {
        Entry {
            who: who.into(),
            id: id.into(),
            op: op.into(),
            t: 1,
            rev: 1,
            data: data.into(),
            auth: vec![],
            policy: "p".repeat(86),
            sig: "s".into(),
        }
    }

    const WHO: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; // 43 x A
    const KEY: &str = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
    const H64: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    #[test]
    fn specs_are_coherent() {
        let mut seen = std::collections::BTreeSet::new();
        for s in SPECS {
            assert!(seen.insert(s.name), "duplicate {}", s.name);
            assert!(s.rows > 0 && !s.ops.is_empty(), "{}", s.name);
            assert!(s.data_max <= 100000, "{}", s.name);
        }
    }

    #[test]
    fn sha256_matches_known_vectors() {
        assert_eq!(
            hex_of(&sha256(b"")),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            hex_of(&sha256(b"abc")),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            hex_of(&sha256(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn threads_accept_and_reject() {
        let s = scope("threads");
        let ok = format!(r#"{{"name":"General","visibility":"public","creator":"{KEY}"}}"#);
        assert!(threads_hook(&entry(WHO, "t1", "create", &ok), &s).is_ok());
        // unknown field
        let bad = format!(r#"{{"name":"x","nope":1,"visibility":"public","creator":"{KEY}"}}"#);
        assert!(threads_hook(&entry(WHO, "t1", "create", &bad), &s).is_err());
        // bad enum
        let bad = format!(r#"{{"name":"x","visibility":"secret","creator":"{KEY}"}}"#);
        assert!(threads_hook(&entry(WHO, "t1", "create", &bad), &s).is_err());
        // auto_archive not in whitelist
        let bad = format!(
            r#"{{"name":"x","visibility":"public","creator":"{KEY}","auto_archive":37}}"#
        );
        assert!(threads_hook(&entry(WHO, "t1", "create", &bad), &s).is_err());
        // archive without archived=true
        assert!(threads_hook(&entry(WHO, "t1", "archive", r#"{"archived":false}"#), &s).is_err());
        assert!(threads_hook(&entry(WHO, "t1", "archive", r#"{"archived":true}"#), &s).is_ok());
        // join/leave need a valid member list
        let ok = format!(r#"{{"members":["{KEY}"]}}"#);
        assert!(threads_hook(&entry(WHO, "t1", "join", &ok), &s).is_ok());
        assert!(threads_hook(&entry(WHO, "t1", "join", r#"{"members":["short"]}"#), &s).is_err());
        // wrong op payload: create payload on lock
        let ok = format!(r#"{{"name":"x","visibility":"public","creator":"{KEY}"}}"#);
        assert!(threads_hook(&entry(WHO, "t1", "lock", &ok), &s).is_err());
    }

    #[test]
    fn forum_accept_and_reject() {
        let s = scope("forum");
        let ok = r#"{"tags":[{"name":"announce","emoji":"\ud83d\udce2","moderated":true}],"sort":"latest","layout":"list"}"#;
        assert!(forum_hook(&entry(WHO, "config", "tag_def", ok), &s).is_ok());
        assert!(forum_hook(&entry(WHO, "config", "tag_def", r#"{"tags":[]}"#), &s).is_ok());
        // >20 tags
        let many = format!(r#"{{"tags":[{}]}}"#, (0..21).map(|i| format!(r#"{{"name":"t{i}","emoji":"e","moderated":false}}"#)).collect::<Vec<_>>().join(","));
        assert!(forum_hook(&entry(WHO, "config", "tag_def", &many), &s).is_err());
        // bad sort enum
        assert!(forum_hook(&entry(WHO, "config", "tag_def", r#"{"sort":"hot"}"#), &s).is_err());
        // post_meta needs a post id
        assert!(forum_hook(&entry(WHO, "p1", "post_meta", r#"{"post":"m1","post_tags":["a"]}"#), &s).is_ok());
        assert!(forum_hook(&entry(WHO, "p1", "post_meta", r#"{"post_tags":["a"]}"#), &s).is_err());
        // pin/lock need post + flag
        assert!(forum_hook(&entry(WHO, "p1", "pin", r#"{"post":"m1","pinned":true}"#), &s).is_ok());
        assert!(forum_hook(&entry(WHO, "p1", "pin", r#"{"post":"m1"}"#), &s).is_err());
        // wrong op: pin payload on lock
        assert!(forum_hook(&entry(WHO, "p1", "lock", r#"{"post":"m1","pinned":true}"#), &s).is_err());
    }

    #[test]
    fn attachments_accept_and_reject() {
        let s = scope("attachments");
        let ok = format!(
            r#"{{"file":"f1","name":"a.png","mime":"image/png","size":1024,"sha256":"{H64}","chunk_size":64000,"chunk_count":1}}"#
        );
        assert!(attachments_hook(&entry(WHO, "f1", "declare", &ok), &s).is_ok());
        // svg / javascript mime rejected
        let bad = format!(
            r#"{{"file":"f1","name":"a.svg","mime":"image/svg+xml","size":1,"sha256":"{H64}","chunk_size":1,"chunk_count":1}}"#
        );
        assert!(attachments_hook(&entry(WHO, "f1", "declare", &bad), &s).is_err());
        // size out of range (> 2^40)
        let bad = format!(
            r#"{{"file":"f1","name":"a.png","mime":"image/png","size":{ },"sha256":"{H64}","chunk_size":1,"chunk_count":1}}"#,
            1u64 << 41
        );
        assert!(attachments_hook(&entry(WHO, "f1", "declare", &bad), &s).is_err());
        // bad sha256 length
        let bad = r#"{"file":"f1","name":"a.png","mime":"image/png","size":1,"sha256":"deadbeef","chunk_size":1,"chunk_count":1}"#;
        assert!(attachments_hook(&entry(WHO, "f1", "declare", bad), &s).is_err());
        // path traversal in name
        let bad = format!(
            r#"{{"file":"f1","name":"../etc/passwd","mime":"text/plain","size":1,"sha256":"{H64}","chunk_size":1,"chunk_count":1}}"#
        );
        assert!(attachments_hook(&entry(WHO, "f1", "declare", &bad), &s).is_err());
        // complete with mismatched blob count
        let bad = format!(r#"{{"file":"f1","state":"complete","chunk_count":2,"blobs":["{H64}"]}}"#);
        assert!(attachments_hook(&entry(WHO, "f1", "complete", &bad), &s).is_err());
        let ok = format!(r#"{{"file":"f1","state":"complete","chunk_count":1,"blobs":["{H64}"]}}"#);
        assert!(attachments_hook(&entry(WHO, "f1", "complete", &ok), &s).is_ok());
        // abort
        assert!(attachments_hook(&entry(WHO, "f1", "abort", r#"{"file":"f1","state":"abort"}"#), &s).is_ok());
    }

    #[test]
    fn blob_verifies_content_address() {
        let s = scope("blob");
        let raw = b"hello, chunk";
        let b64 = B64.encode(raw);
        let id = hex_of(&sha256(raw));
        let data = format!(r#"{{"data":"{b64}"}}"#);
        assert!(blob_hook(&entry(WHO, &id, "chunk", &data), &s).is_ok());
        // wrong id (tampered address)
        let wrong = "b".repeat(64);
        assert!(blob_hook(&entry(WHO, &wrong, "chunk", &data), &s).is_err());
        // oversized decoded chunk (> 64000)
        let big = "x".repeat(64001);
        let big_b64 = B64.encode(big.as_bytes());
        let big_id = hex_of(&sha256(big.as_bytes()));
        let big_data = format!(r#"{{"data":"{big_b64}"}}"#);
        assert!(blob_hook(&entry(WHO, &big_id, "chunk", &big_data), &s).is_err());
        // invalid base64
        assert!(blob_hook(&entry(WHO, &id, "chunk", r#"{"data":"!!!"}"#), &s).is_err());
    }

    #[test]
    fn archive_accept_and_reject() {
        let s = scope("archive");
        let ok = format!(
            r#"{{"from_t":1,"to_t":100,"count":42,"root":"{H64}","blobs":["{H64}"]}}"#
        );
        assert!(archive_hook(&entry(WHO, "cp1", "checkpoint", &ok), &s).is_ok());
        // prev chain id
        let ok = format!(
            r#"{{"from_t":101,"to_t":200,"count":42,"root":"{H64}","blobs":[],"prev":"cp1"}}"#
        );
        assert!(archive_hook(&entry(WHO, "cp2", "checkpoint", &ok), &s).is_ok());
        // range inverted
        let bad = format!(
            r#"{{"from_t":200,"to_t":100,"count":1,"root":"{H64}","blobs":[]}}"#
        );
        assert!(archive_hook(&entry(WHO, "cp1", "checkpoint", &bad), &s).is_err());
        // count out of range
        let bad = format!(r#"{{"from_t":1,"to_t":2,"count":0,"root":"{H64}","blobs":[]}}"#);
        assert!(archive_hook(&entry(WHO, "cp1", "checkpoint", &bad), &s).is_err());
        // missing field (serde fail closed)
        assert!(archive_hook(&entry(WHO, "cp1", "checkpoint", r#"{"from_t":1}"#), &s).is_err());
    }

    #[test]
    fn emoji_accept_and_reject() {
        let s = scope("emoji");
        let ok = format!(r#"{{"shortcode":"wave","image":"{H64}","animated":true,"cross_server":false}}"#);
        assert!(emoji_hook(&entry(WHO, "wave", "add", &ok), &s).is_ok());
        // bad shortcode (uppercase / dash)
        assert!(emoji_hook(&entry(WHO, "W", "add", r#"{"shortcode":"Wave","image":"a"}"#), &s).is_err());
        // too short
        assert!(emoji_hook(&entry(WHO, "a", "add", &format!(r#"{{"shortcode":"a","image":"{H64}"}}"#)), &s).is_err());
        // remove with just shortcode
        assert!(emoji_hook(&entry(WHO, "wave", "remove", r#"{"shortcode":"wave"}"#), &s).is_ok());
        // remove carrying image -> wrong payload
        let bad = format!(r#"{{"shortcode":"wave","image":"{H64}"}}"#);
        assert!(emoji_hook(&entry(WHO, "wave", "remove", &bad), &s).is_err());
    }

    #[test]
    fn stickers_accept_and_reject() {
        let s = scope("stickers");
        let ok = format!(
            r#"{{"name":"Cats","stickers":[{{"name":"meow","tags":["cat"],"format":"png","blob":"{H64}"}}]}}"#
        );
        assert!(stickers_hook(&entry(WHO, "pack1", "set", &ok), &s).is_ok());
        // bad format
        let bad = format!(
            r#"{{"name":"Cats","stickers":[{{"name":"meow","tags":[],"format":"svg","blob":"{H64}"}}]}}"#
        );
        assert!(stickers_hook(&entry(WHO, "pack1", "set", &bad), &s).is_err());
        // >60 stickers
        let many = format!(
            r#"{{"name":"Big","stickers":[{}]}}"#,
            (0..61)
                .map(|i| format!(r#"{{"name":"s{i}","tags":[],"format":"png","blob":"{H64}"}}"#))
                .collect::<Vec<_>>()
                .join(",")
        );
        assert!(stickers_hook(&entry(WHO, "pack1", "set", &many), &s).is_err());
        // remove needs no payload
        assert!(stickers_hook(&entry(WHO, "pack1", "remove", "{}"), &s).is_ok());
    }

    #[test]
    fn soundboard_accept_and_reject() {
        let s = scope("soundboard");
        let ok = format!(
            r#"{{"name":"airhorn","emoji":"\ud83d\udce3","volume":80,"blob":"{H64}","duration_ms":1500,"size":64000,"uploader":"{WHO}"}}"#
        );
        assert!(soundboard_hook(&entry(WHO, "s1", "add", &ok), &s).is_ok());
        // volume out of range
        let bad = format!(
            r#"{{"name":"airhorn","emoji":"x","volume":101,"blob":"{H64}","duration_ms":1,"size":1,"uploader":"{WHO}"}}"#
        );
        assert!(soundboard_hook(&entry(WHO, "s1", "add", &bad), &s).is_err());
        // uploader must be the author
        let bad = format!(
            r#"{{"name":"airhorn","emoji":"x","volume":1,"blob":"{H64}","duration_ms":1,"size":1,"uploader":"{KEY}"}}"#
        );
        assert!(soundboard_hook(&entry(WHO, "s1", "add", &bad), &s).is_err());
        // duration over cap
        let bad = format!(
            r#"{{"name":"airhorn","emoji":"x","volume":1,"blob":"{H64}","duration_ms":999999,"size":1,"uploader":"{WHO}"}}"#
        );
        assert!(soundboard_hook(&entry(WHO, "s1", "add", &bad), &s).is_err());
        // update needs a name
        assert!(soundboard_hook(&entry(WHO, "s1", "update", r#"{"name":"airhorn","volume":50}"#), &s).is_ok());
        assert!(soundboard_hook(&entry(WHO, "s1", "update", r#"{"volume":50}"#), &s).is_err());
        // remove needs only name
        assert!(soundboard_hook(&entry(WHO, "s1", "remove", r#"{"name":"airhorn"}"#), &s).is_ok());
    }
}
