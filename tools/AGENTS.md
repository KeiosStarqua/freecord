# tools/ — Dev server, lab, build scripts

## Purpose

Các công cụ vận hành phát triển: HTTP loopback server, dựng peer Freenet cô lập, lab nhiều profile, dữ liệu mẫu, STUN loopback, website build và tải binary đã ghim.

## Ownership

- `dev-server/server.mjs`: HTTP loopback app; tự build `@freecord/web` khi stale (input gồm cả `dist/freecord-discover.wasm`), nạp `dist/server/server.js` (Start server entry) và truyền `{client, token, profile, mode, ice, label, websiteKey?}` của từng server qua Start request context `{context:{freecord}}`; phục vụ `dist/client/_shell.html` cho đường SPA và asset `dist/client/*`, forward `/api`, `/session`, `/changes`; giữ CSP chặt (có sha256 hash bootstrap script của shell), guard Host/Origin/Sec-Fetch-Site, SSE và ETag. Export `serve({client, port, mode, ice, label, websiteKey})` cho lab/test; env standalone (`PORT`, `FREENET_PORT`, `FREECORD_HOME`, `FREECORD_ICE`, `FREECORD_WEBSITE_KEY`) giữ nguyên. `/session` trả thêm `websiteKey` để liên kết mời loopback dùng cả `http://freenet.localhost/v1/contract/web/<key>/#join=...` lẫn `https://freenet.org/open#<key>/?join=...` (vẫn đọc `?invitation=...` cũ).
- `lab/peer.mjs`: spawn `freenet local` ở cổng chỉ định với các thư mục config/data/log 0700 trong home truyền vào.
- `lab/lab.mjs`, `lab/seed.mjs`: lab nhiều profile (Kai, Mira...) dùng `Client` + `seed` dữ liệu mẫu; lab dùng peer local và STUN loopback.
- `lab/loopback.mjs`: STUN binding responder chỉ IPv4 loopback cho test/lab.
- `apps/web/scripts/build-website.ts` (không còn ở `tools/lab`): build container SPA TanStack Start (`FREECORD_CONTAINER=1 vite build`) thành `apps/web/dist-website/index.html` (gitignored) một file inline (CSS/JS inline, wasm inline, `/logo.svg` và `/field.svg` thành data URI).
- `lab/landscape.mjs`: sinh minh họa vector mẫu vào `apps/web/public/field.svg`.
- `scripts/contract.sh`: build Rust contract `wasm32-unknown-unknown` từ workspace (`freecord`, `freecord-registry`, `freecord-vault-delegate`, `freecord-preserve-delegate`, `freecord-media-object`, `freecord-discover`) và copy ra `packages/contract-artifacts/dist/{freecord,freecord-registry,freecord-vault-delegate,freecord-preserve-delegate,freecord-media-object,freecord-discover}.wasm`, kiểm export `update_state` của các contract và `process` của hai delegate (vault, preserve).
- `scripts/check-freeze.mjs`: kiểm bất biến đóng băng — `blake3(dist/freecord.wasm) == contracts.json current`, `blake3(dist/freecord-discover.wasm) == contracts.json discover.hash`, media allowlist và registry schema v2 hợp lệ; nhận base ref tùy chọn làm arg để bắt wasm đổi mà registry chưa đổi. Không đổi gì, chỉ exit khác 0 khi lệch.
- `scripts/sign-pointer.mjs`: đọc seed nhà phát hành từ env `FREECORD_PUBLISHER_SEED` (không argv, không log), ký upgrade pointer `{current, protocol, minProtocol, issued}` và ghi `publisher`+`pointer`+`release.hash` (blake3 wasm registry) vào `contracts.json`.
- `scripts/publish-release.mjs`: `pnpm run release:publish` — đẩy `{body,sig}` đã ký trong `contracts.json` lên release registry contract trên peer (`FREENET_PORT`, mặc định 7509); không đọc seed, chỉ chuyển tiếp (contract tự xác minh chữ ký). Chạy sau `sign-pointer.mjs`.
- `scripts/release-contract.sh`: `FREECORD_NEW_GENERATION=1 pnpm run release:contract` — build wasm rồi in các bước registry phải làm, chạy `check-freeze` để chặn khi chưa đóng băng.
- `scripts/release-web.sh`: `pnpm run release:web` — chạy `check-freeze`, `pnpm run build:web`, rồi `fdev -p ${FREENET_PORT:-7509} website update ./apps/web/dist-website --key freecord --timeout 45`.
- `scripts/setup-linux.sh`: tải `freenet` và `fdev` 1.0.0 từ GitHub, kiểm SHA-256, cài vào `.bin/` ở root repo (không sudo, không cài service).
- `scripts/try-freecord.sh`, `scripts/run-website.sh`: dựng binary/install nếu thiếu rồi chạy lab hoặc publish/test website container trên peer cô lập (`tests/container.ts`).
- `media-custodian/custodian.ts`: CLI custodian FreeMedia tùy chọn (`status/list/offer/release/expire/check/catalog-repair`), store 0600/0700; xem `tools/media-custodian/AGENTS.md`.

## Local Contracts

- `setup-linux.sh` chỉ cho Linux x86-64; không đổi hash để "cho chạy", không tự tải bản khác.
- Lab chỉ bind loopback; cổng qua `LAB_PORT`, `LAB_PEER_PORT`; dữ liệu lab trong `LAB_HOME` tách khỏi hồ sơ người dùng.
- Mọi script chạy với `process.umask(0o077)` khi ghi hồ sơ/khóa; không in khóa hay invite ra log.
- `build-website.ts` giữ `dist-website/index.html` tự chứa: inline script/style/wasm, chặn `</script` trong payload; dùng đường dẫn từ `import.meta.url`, không phụ thuộc cwd. `dist-website` là output sinh tự động, không commit; build lại trước mỗi lần publish.
- `dev-server/server.mjs` giữ CSP chặt và chỉ bind `127.0.0.1`; phục vụ asset từ `dist/client` không cho path traversal.

## Work Guidance

- Sửa lab/seed/peer: chạy `pnpm run test:integration` hoặc `pnpm run test:network`; sửa web build: `pnpm run build:web` rồi `pnpm run test:container`.
- `pnpm run build`/`build:web` không bao giờ build lại wasm; muốn build wasm phải chạy `pnpm run build:contract` (hoặc `release:contract` cho thế hệ mới).
- Khi sửa `contracts.json` phải giữ `check:freeze` và `tests/contracts-registry.test.ts` xanh.
- Không dùng chung `WEBSITE_HOME`/`LAB_HOME` cho nhiều tiến trình đồng thời.

## Verification

- `pnpm run test:integration`, `pnpm run test:network`, `pnpm run test:browser`, `pnpm run test:container`.

## Child DOX Index

Không có child doc.
