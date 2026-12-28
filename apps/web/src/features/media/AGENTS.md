# apps/web/src/features/media/ — Transport media web

## Purpose

Lớp `WebMediaTransport` nối `@freecord/media` với loopback server (`/media/put`, `/media/get`) hoặc websocket Freenet của website container (`native.mediaPut/mediaGet`).

## Ownership

- `media-transport.ts`: `wireRef`, `WebMediaTransport` (capabilities, putImmutable, get); lỗi `MediaError` giữ code; token `X-Freecord` lấy từ session; `fetch` gọi qua `globalThis`.

## Local Contracts

- Không preload/tải media trước khi xác thực người gửi/hội thoại ở controller; không nới CSP (`connect-src 'self'`); không đưa DEK/plaintext private vào DOM ngoài Blob URL trong phiên.
- Request `/media/*` phải cùng origin + token session; server kiểm Host/Origin/Sec-Fetch-Site và giới hạn body 2 MB.

## Work Guidance

- Sửa transport: chạy `node --test tests/media/*.test.ts`, `CHROMIUM=… pnpm run test:browser`, `CHROMIUM=… pnpm run test:container`.

## Verification

- `apps/web/node_modules/.bin/tsc -p apps/web/tsconfig.json --noEmit`; browser/container tests.

## Child DOX Index

Không có child doc.
