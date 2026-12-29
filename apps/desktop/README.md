# Freecord Desktop (Rune)

Ứng dụng desktop native cho Freecord, viết bằng Rust trên [Rune](https://github.com/anomalyco/rune).
App nói chuyện trực tiếp với node Freenet cục bộ qua WebSocket API native
(`/v1/contract/command?encodingProtocol=native`) và đọc chung hồ sơ
`~/.freecord/v2/identity-v2.json` với web/CLI — không cần Node sidecar, không webview/Chromium.

## Chạy

Yêu cầu: node Freenet chạy ở `127.0.0.1:7509` (hoặc trỏ `--node host:port` / `FREENET_NODE`) và
hồ sơ Freecord đã có ít nhất một cộng đồng (tạo/join bằng web hoặc
`node apps/cli/src/index.mjs create "My community" --nick You`).

```bash
cd apps/desktop
cargo run                       # mở cửa sổ desktop
cargo run -- --node 127.0.0.1:7509 --home ~/.freecord/v2
cargo run -- --snap out.png --scene chat    # render headless (demo data)
cargo run -- --tree out.json --scene welcome
cargo test                      # test crypto + view/state (không cần mạng)
```

Build qua pueue theo quy ước máy này:

```bash
cd apps/desktop
id=$(pueue add --group rust --print-task-id --working-directory "$PWD" -- cargo test)
pueue wait --quiet --status success "$id"; pueue log --full "$id"
```

Kiểm tra live (cần hồ sơ có cộng đồng trên node cục bộ; gửi một tin thử):

```bash
FREECORD_LIVE_TEST=1 cargo test live_snapshot -- --nocapture
```

## Hiện có (MVP)

- Danh sách cộng đồng từ `identity-v2.json`, rail chuyển cộng đồng.
- Sidebar kênh theo layout `guild` (text/forum/announcement; kênh voice/stage chỉ hiển thị).
- Tin nhắn: đọc scope `chat` legacy, trang v3 (`v3p-*`) và journal v3 (`v3j-*`, fallback khi
  index page thiếu), giải mã row theo policy (boxes hoặc room key), bỏ tin đã ẩn
  (`space.hidden`, `moderation`).
- Gửi tin vào kênh chữ bằng row `post` ký theo domain `entry` (tương thích client hiện tại).
- Tự nối lại khi node Freenet tắt/mở; poll snapshot mỗi ~2 giây; lỗi hiện banner có nút Dismiss.
- Headless scenes `chat` / `welcome` cho `--snap`/`--tree`/`--script`.

## Chưa có

- Tạo/join cộng đồng, identity mới, vault/backup ngay trong app (dùng web/CLI rồi bấm Refresh).
- Gửi qua journal/page v3 mới (hiện ghi vào scope `chat` gốc, client vẫn đọc được), reaction,
  reply/thread, sửa/xóa, poll/event, file/FreeMedia, DM/Home, Discover, voice, moderation UI.
- Legacy contract migration (`contracts.json` `legacy[]`), cache đĩa, tự cập nhật.
- Giao diện sáng/tối theo hệ thống (hiện cố định palette tối của Freecord).

## Cấu trúc

- `src/node.rs` — WebSocket client tới node Freenet (bincode `ClientRequest`/`HostResponse`).
- `src/crypto.rs` — bản Rust của phần `@freecord/crypto` cần dùng (ed25519, x25519/HKDF,
  AES-256-GCM, chữ ký row) — khớp test vector của `packages/crypto/src/keys.ts`.
- `src/client.rs` — đọc identity, tính contract key từ `contracts.json` (`current`), snapshot/send.
- `src/state.rs` — state UI + worker thread (reconnect + poll).
- `src/view.rs`, `src/theme.rs` — giao diện Rune; palette/avatar lấy từ crate
  `freecord-design-tokens` (sinh từ DTCG JSON, dùng chung với web).

Dự án Cargo này là workspace riêng (`[workspace]` trong `apps/desktop/Cargo.toml`) để thêm Rune
không làm đổi lockfile/toolchain của contract WASM ở root.
