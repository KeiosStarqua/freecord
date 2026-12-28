# lib/ — Adapter client và tích hợp

## Purpose

Đóng gói cách Node client kết nối peer Freenet cục bộ (`Client`) và cung cấp Bot SDK + webhook loopback cho bot.

## Ownership

- `client.mjs`: `tool(name)` tìm binary trong env biến in hoa hoặc `.bin` rồi PATH; class `Client extends Native`, lưu hồ sơ `identity-v2.json` mode 0600 trong thư mục 0700.
- `integrations.mjs`: class `Bot` (poll tuần tự, bỏ qua lịch sử/edit/echo) và `webhook({bot, channel, token, port})`.

## Local Contracts

- `tool('freenet')` đọc `FREENET` hoặc `.bin/freenet` rồi PATH; không cho gọi shell.
- Client mặc định `ws://127.0.0.1:<port>/v1/contract/command` cổng 7509; mọi call đi qua hàng đợi của `Native`.
- Webhook chỉ nhận POST không có `Origin` vào đúng một kênh cố định, kiểm bearer token timing-safe >= 32 ký tự, giới hạn 1 request/giây, không nhận room ID/lệnh từ body.
- Bot chỉ phản hồi tin của thành viên hiện tại, best-effort, không dùng như hàng đợi bảo đảm; profile bot phải tách khỏi profile người dùng.

## Work Guidance

- Sửa adapter/integration: chạy `npm run test:integration`; logic chiếu liên quan `app/model.mjs` thì chạy thêm `npm test`.

## Verification

- `npm run test:integration` (server, bot, webhook, peer cục bộ).

## Child DOX Index

Không có child doc.
