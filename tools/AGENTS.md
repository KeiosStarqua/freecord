# tools/ — Dev server, lab, build scripts

## Purpose

Các công cụ vận hành phát triển: HTTP loopback server, dựng peer Freenet cô lập, lab nhiều profile, dữ liệu mẫu, STUN loopback, website build và tải binary đã ghim.

## Ownership

- `dev-server/server.mjs`: HTTP loopback app, session token, kiểm tra origin/host, route tĩnh cố định ánh xạ `apps/web/src` (`.mjs`/`.css`) và `apps/web/public` (`.svg`/`.webmanifest`), snapshot có ETag; `/vault.mjs` được esbuild bundle tại chỗ để UI loopback dùng được dependency BIP-39/Noble; export `serve` cho lab/test.
- `lab/peer.mjs`: spawn `freenet local` ở cổng chỉ định với các thư mục config/data/log 0700 trong home truyền vào.
- `lab/lab.mjs`, `lab/seed.mjs`: lab nhiều profile (Kai, Mira...) dùng `Client` + `seed` dữ liệu mẫu; lab dùng peer local và STUN loopback.
- `lab/loopback.mjs`: STUN binding responder chỉ IPv4 loopback cho test/lab.
- `lab/web.mjs`: bundle `packages/transport/src/browser.mjs` + `apps/web/` bằng esbuild thành `apps/website/index.html` một file inline (wasm base64, CSS/JS inline; CSS gồm `tokens.css` + `tailwind.css` + `ui.css` theo thứ tự).
- `lab/landscape.mjs`: sinh minh họa vector mẫu vào `apps/web/public/field.svg`.
- `scripts/contract.sh`: build Rust contract `wasm32-unknown-unknown` từ workspace và copy ra `packages/contract-artifacts/dist/freecord.wasm`, kiểm export `update_state`.
- `scripts/setup-linux.sh`: tải `freenet` và `fdev` 1.0.0 từ GitHub, kiểm SHA-256, cài vào `.bin/` ở root repo (không sudo, không cài service).
- `scripts/try-freecord.sh`, `scripts/run-website.sh`: dựng binary/install nếu thiếu rồi chạy lab hoặc publish/test website container trên peer cô lập (`tests/container.mjs`).

## Local Contracts

- `setup-linux.sh` chỉ cho Linux x86-64; không đổi hash để "cho chạy", không tự tải bản khác.
- Lab chỉ bind loopback; cổng qua `LAB_PORT`, `LAB_PEER_PORT`; dữ liệu lab trong `LAB_HOME` tách khỏi hồ sơ người dùng.
- Mọi script chạy với `process.umask(0o077)` khi ghi hồ sơ/khóa; không in khóa hay invite ra log.
- `lab/web.mjs` giữ `apps/website/index.html` tự chứa: inline script/style/wasm, chặn `</script` trong payload; dùng đường dẫn từ `import.meta.url`, không phụ thuộc cwd.
- `dev-server/server.mjs` giữ CSP chặt và chỉ bind `127.0.0.1`; route tĩnh không cho path traversal.

## Work Guidance

- Sửa lab/seed/peer: chạy `pnpm run test:integration` hoặc `pnpm run test:network`; sửa web build: `pnpm run build:web` rồi `pnpm run test:container`.
- Không dùng chung `WEBSITE_HOME`/`LAB_HOME` cho nhiều tiến trình đồng thời.

## Verification

- `pnpm run test:integration`, `pnpm run test:network`, `pnpm run test:browser`, `pnpm run test:container`.

## Child DOX Index

Không có child doc.
