# scripts/ — Lab, peer, seed và build

## Purpose

Các công cụ vận hành phát triển: dựng peer Freenet cô lập, lab nhiều profile, dữ liệu mẫu, STUN loopback, bot mẫu, build website và tải binary đã ghim.

## Ownership

- `peer.mjs`: spawn `freenet local` ở cổng chỉ định với các thư mục config/data/log 0700 trong home truyền vào.
- `lab.mjs`, `seed.mjs`: lab nhiều profile (Kai, Mira...) dùng `Client` + `seed` dữ liệu mẫu; lab dùng peer local và STUN loopback.
- `loopback.mjs`: STUN binding responder chỉ IPv4 loopback cho test/lab.
- `bot.mjs`: bot mẫu (`/ping`, `/rules`, `/roster`) + webhook, dùng `Client`/`Bot` với `FREECORD_BOT_HOME`, `FREECORD_BOT_INVITE`.
- `cli.mjs`: CLI JSON cho Agent (`rooms`, `create`, `invite`, `accept`, `snapshot`, `send`, `edit`, `delete`, `react`, `vote`, `dm`, `nick`, `leave`, `call`...); tự dùng server loopback đang chạy (`/session` + `/api`) hoặc `--native` nối trực tiếp `Client`.
- `web.mjs`: bundle `src/browser.mjs` + `app/` bằng esbuild thành `website/index.html` một file inline (wasm base64, CSS/JS inline).
- `contract.sh`: build Rust contract `wasm32-unknown-unknown` và copy ra `app/freecord.wasm`, kiểm export `update_state`.
- `landscape.mjs`: sinh minh họa vector mẫu.
- `setup-linux.sh`: tải `freenet` và `fdev` 1.0.0 từ GitHub, kiểm SHA-256, cài vào `.bin/` (không sudo, không cài service).

## Local Contracts

- `setup-linux.sh` chỉ cho Linux x86-64; không đổi hash để "cho chạy", không tự tải bản khác.
- Lab chỉ bind loopback; cổng qua `LAB_PORT`, `LAB_PEER_PORT`; dữ liệu lab trong `LAB_HOME` tách khỏi hồ sơ người dùng.
- Mọi script chạy với `process.umask(0o077)` khi ghi hồ sơ/khóa; không in khóa hay invite ra log.
- `scripts/web.mjs` giữ `website/index.html` tự chứa: inline script/style/wasm, chặn `</script` trong payload.
- `cli.mjs` chỉ nhận URL loopback, output JSON, không in token server; không chạy native khi server cùng hồ sơ đang chạy (tự ưu tiên HTTP nếu có server). Giữ `--` cho văn bản bắt đầu bằng tên flag.

## Work Guidance

- Sửa lab/seed/peer: chạy `npm run test:integration` hoặc `npm run test:network`; sửa web build: `npm run build:web` rồi `npm run test:container`.
- Không dùng chung `WEBSITE_HOME`/`LAB_HOME` cho nhiều tiến trình đồng thời.

## Verification

- `npm run test:integration`, `npm run test:network`, `npm run test:browser`, `npm run test:container`.

## Child DOX Index

Không có child doc.
