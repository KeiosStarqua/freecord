# FreeMedia v1 — báo cáo kiểm thử

Ngày chạy: 2026-12-29 (giờ máy GMT+7), Linux x86-64. Node v22.23.4, pnpm 12.30.1, Rust 1.101.0 (pinned, `wasm32-unknown-unknown`), freenet-core 1.0.0, `@freenetorg/freenet-stdlib` 0.4.0, `freenet-stdlib` crate 0.8.5, Playwright 1.62.1 + Chromium 157.0.8103.38 (`/home/keios/.nix-profile/bin/chromium`). Peer test dùng thư mục tạm cô lập; không chạy trên dữ liệu người dùng thật.

## Publish website (local peer)

- `pnpm run build:web` rồi `fdev -p 7509 website update ./apps/web/dist-website --key freecord --timeout 45` → published contract `8CxZ1CvAiktBLzFFj3Qv14pxgkMcGfE1kGoGHTwodX68`, URL `http://127.0.0.1:7509/v1/contract/web/8CxZ1CvAiktBLzFFj3Qv14pxgkMcGfE1kGoGHTwodX68/` (local peer, 2026-12-29).

## Artifact

- `packages/contract-artifacts/dist/freecord-media-object.wasm` blake3 = `0ec077312ec9305646932a55485299c5b26efa7c966ff2d29779eacd6d276f7b` (`WASM_CODE_HASH_HEX` trong `packages/media/src/protocol.ts`).
- `freecord.wasm`/`freecord-registry.wasm`/`freecord-vault-delegate.wasm` không đổi byte; `pnpm run check:freeze` xanh (current `99bd4d18…4a11`, media hash khớp allowlist).

## Lệnh đã chạy và kết quả

| Lệnh | Kết quả | Ghi chú |
| --- | --- | --- |
| `cargo test -p freecord-media-object` (qua pueue group `rust`) | PASS — 6 test | params/state caps, immutability, delta reject, summary, SHA-256 vector |
| `bash tools/scripts/contract.sh` (qua pueue group `rust`) | PASS | Build 4 wasm; export `update_state` có ở 3 contract, `process` ở delegate |
| `pnpm run check:freeze` | PASS | Registry + artifact media khớp allowlist |
| `pnpm test` (turbo) | PASS — 7 tasks | Gồm `@freecord/media` 17 test (protocol 8 + media 9), `@freecord/web` 13 test (model 10 + vault 3), transport/ui/design-tokens |
| `pnpm run test:media:peer` = `node tests/media/peer-smoke.ts` + `node tests/media/peer-native.ts` | PASS | 1 peer cô lập cho mỗi script; xem chi tiết dưới |
| `CHROMIUM=… pnpm run test:browser` | PASS | Bốn nhóm UI + gồm FreeMedia upload/download 70,000 byte qua web thật |
| `CHROMIUM=… pnpm run test:container` | PASS | Build container website, peer cô lập, hai browser context, vault delegate, tin nhắn trực tiếp |
| `apps/web/node_modules/.bin/tsc -p apps/web/tsconfig.json --noEmit` | PASS | Không lỗi type ở web + media/storage API |
| `pnpm run build:web` | PASS | `apps/web/dist-website/index.html` ~4.9 MB inline |
| `pnpm run test:integration` | PASS | HTTP/server/bot/webhook/global DM/ban qua peer cô lập (không hồi quy) |
| `node --test tests/model.test.ts` | PASS — 10 test | Có test mới `mediaRef` pass/drop, DM media projection |

### `peer-smoke.ts`

```
✓ immutable binary PUT/GET verified across two client connections 0ec077312ec9
✓ tampered PUT rejected
✓ mismatched ref verification rejected
✓ private upload committed 7 objects; reference bytes 581
✓ private roundtrip download/thumbnail verified over real peer
✓ context binding enforced
```

### `peer-native.ts`

```
✓ private channel: one River row delta, reference bytes 685 no part rows/plaintext in raw contract state
✓ private channel: recipient retrieved exact 600,000 bytes
✓ DM: pairwise-encrypted attachment retrieved exact 7000 bytes
```

### `test:browser` (các dòng liên quan media)

```
✓ Mobile navigation and 70,000-byte FreeMedia v1 attachment upload
✓ FreeMedia v1 attachment downloaded and verified byte-identical
```

Browser test dùng community seed `Orbit Studio` (tạo không `public` ⇒ private); upload đi qua `/media/put` loopback → `FreenetMediaTransport` → contract thật; download ở profile thứ hai qua `/media/get`, tạo Blob URL và tải về kiểm byte. Script cũng sửa 2 lỗi tiềm ẩn của test harness: `fetch` phải gọi từ `globalThis` (đã sửa trong transport web) và URL mời local `?invitation=` cho guest. Playwright headless-shell của cache chưa cài; test dùng `CHROMIUM` do môi trường cung cấp.

### Custodian CLI smoke

Đã chạy `node tools/media-custodian/custodian.ts --help`, `status`, `offer` với offer ký thật (bundle 3 object), `check --port 1` (localOk 3, localBad 0, repaired 0) và `release`; file store mode 600. Kết quả: receipt `offerId: cli-offer-001`, `bytes: 66116`, `objects: 3`; release xóa usedBytes về 0.

## Chưa chạy / giới hạn

- **NOT RUN:** 3–5 peer độc lập, sender node tắt hẳn rồi recipient mới GET (T15/T16/T26), bắt packet raw/TLS/log audit (T30), `kill -9` thật giữa upload (T10 chỉ restart instance), test cộng đồng `max_message_size=1000` thật (T29), test membership epoch/revocation sau upload (T08), rate-limit abuse dài hạn (T27).
- **Chưa có:** browser store bền (outbox/pin/repair qua reload); UI pin/probe/repair/custodian; control plane offer qua Freenet; 20 MiB/100 MiB qua mạng Freenet thật (chỉ đo trong memory transport); global Home DM attachment.
- **Không có audit bảo mật/mã hóa độc lập.** RS/GF tự triển khai trong repo với golden vector nội bộ; CBOR là subset tự viết (RFC 8949 deterministic core) không dùng thư viện ngoài.
- `tools/scripts/contract.sh` cần PATH có cargo; đã thêm fallback dùng `$CARGO_HOME/bin` để chọn rustup proxy đúng toolchain 1.101.0 khi shell chạy qua pueue không có `~/.cargo/bin`.
