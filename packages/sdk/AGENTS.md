# packages/sdk/ — Adapter client và tích hợp

## Purpose

Đóng gói cách Node client kết nối peer Freenet cục bộ (`Client`) và cung cấp Bot SDK + webhook loopback cho bot (`@freecord/sdk`).

## Ownership

- `src/client.mjs`: `tool(name)` tìm binary trong env biến in hoa hoặc `.bin` (ở root repo) rồi PATH; class `Client extends Native`, lưu hồ sơ `identity-v2.json` mode 0600 trong thư mục 0700; đọc wasm room/media/discover từ `packages/contract-artifacts/dist/` (`freecord.wasm`, `freecord-media-object.wasm`, `freecord-discover.wasm`) và truyền nguyên `contracts.json` qua `registry` (để có `client.compat()`). Export `.` → client.
- `src/integrations.mjs`: class `Bot` (poll tuần tự, bỏ qua lịch sử/edit/echo) và `webhook({bot, channel, token, port})`. Export `./integrations`.
- `package.json`: dependency `@freecord/transport`, `@freecord/web`, `@freecord/contract-artifacts`.

## Local Contracts

- `tool('freenet')` đọc `FREENET` hoặc `.bin/freenet` rồi PATH; không cho gọi shell.
- Client mặc định `ws://127.0.0.1:<port>/v1/contract/command` cổng 7509; mọi call đi qua `Native.call` (đọc/snapshot song song, ghi khóa theo phòng/toàn cục/state).
- Webhook chỉ nhận POST không có `Origin` vào đúng một kênh cố định, kiểm bearer token timing-safe >= 32 ký tự, giới hạn 1 request/giây, không nhận room ID/lệnh từ body.
- Bot chỉ phản hồi tin của thành viên hiện tại, best-effort, không dùng như hàng đợi bảo đảm; profile bot phải tách khỏi profile người dùng.

## Work Guidance

- Sửa adapter/integration: chạy `pnpm run test:integration`; logic chiếu liên quan `apps/web/src/model.ts` thì chạy thêm `pnpm test`.

## Verification

- `pnpm run test:integration` (server, bot, webhook, peer cục bộ).

## Child DOX Index

Không có child doc.
