# apps/desktop

## Purpose

Native Freecord desktop client built on [Rune](https://github.com/anomalyco/rune). It talks
directly to the local Freenet node's WebSocket API (`/v1/contract/command?encodingProtocol=native`)
and reads the same `~/.freecord/v2/identity-v2.json` profile as the CLI and loopback server — no
Node sidecar and no webview.

## Ownership

- `Cargo.toml`, `Cargo.lock` — standalone Cargo workspace (`[workspace]` in its manifest) so the
  root contracts workspace never sees Rune/wgpu dependencies and the frozen WASM builds stay
  untouched. Rune is pinned to one rev;
  every bump must update `rune`, the `[patch.crates-io]` entries and `Cargo.lock` together.
- `src/crypto.rs` — port of the subset of `@freecord/crypto` the client needs (base64url, ed25519,
  x25519/HKDF pair key, AES-256-GCM boxes, entry signatures). Keep it byte-compatible with
  `packages/crypto/src/keys.ts`; the test vectors come from that implementation.
- `src/node.rs` — Freenet node WebSocket client (bincode `ClientRequest` / `HostResponse`, stream
  chunks, contract GET/UPDATE) using `freenet-stdlib` 0.12.2 and `tungstenite`. The wire pattern
  follows `better-river/apps/river-app/src/rooms/socket.rs`.
- `src/client.rs` — Freecord read/send path: identity load, contract keys from
  `packages/contract-artifacts/contracts.json`'s `current` hash, layout/members/legacy chat,
  v3 pages (`v3p-*`) and journals (`v3j-*`), and legacy chat-scope posts.
- `src/state.rs` — UI state and the background worker thread (reconnect, 2 s snapshot poll).
- `src/view.rs`, `src/theme.rs` — Rune view and palette adapter over `freecord-design-tokens`
  (`crates/freecord-design-tokens`, generated from DTCG JSON). Do not hardcode palette hexes in
  the app; add tokens and regenerate instead. UI text is English.

## Local Contracts

- Code lives only in `apps/desktop/`. Do not add it to the root Cargo workspace or change the
  contract build/toolchain.
- Rust builds go through pueue group `rust` (see repo root `AGENTS.md`).
- `FREENET_NODE` / `--node` selects the node (default `127.0.0.1:7509`); `FREECORD_HOME` / `--home`
  selects the profile dir (default `~/.freecord/v2`).
- New posts are written as legacy `chat` scope `post` rows (signed with the `entry` domain), which
  current clients still read. v3 page/journal writes from the desktop app are not implemented yet.

## Work Guidance

- Prefer porting Freecord behaviour from `packages/transport/src/native` rather than inventing new
  wire shapes; verify crypto changes against `packages/crypto/src/keys.ts` via node.
- Keep network work on the worker thread; never block `view`/`poll`.
- Headless snapshots use the demo scenes (`--scene chat` / `--scene welcome`) and never touch the
  network.

## Verification

- `cd apps/desktop && cargo test` (crypto vectors, view/state tests). Run through pueue:
  `id=$(pueue add --group rust --print-task-id --working-directory "$PWD/apps/desktop" -- cargo test); pueue wait --quiet --status success "$id"; pueue log --full "$id"`.
- Live check against a local node with a profile room:
  `FREECORD_LIVE_TEST=1 cargo test live_snapshot -- --nocapture`.
- Headless render: `cargo run -- --snap out.png --scene chat` (and `--tree out.json`).

## Child DOX Index

None.
