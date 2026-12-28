# tools/media-custodian/ — Custodian CLI tùy chọn

## Purpose

CLI Node/TS cho custodian FreeMedia do người dùng tự vận hành: nhận offer đã ký, lưu byte object ciphertext/exact (không khóa nội dung), kiểm quota/TTL, xuất receipt, kiểm tra/re-PUT object mất về key gốc và repair shard từ catalog mờ.

## Ownership

- `custodian.ts`: argument parser, lệnh `status/list/offer/release/expire/check/catalog-repair`, dùng `@freecord/media` (`Custodian`, `FileStore`, `FreenetMediaTransport`, `openFreenetWs`).
- `package.json`: dependency `@freecord/media` workspace.

## Local Contracts

- Store là thư mục truyền `--dir`; file mode 0600/0700; không log khóa/DEK; không nhận/xuất khóa nội dung; offer phải verify chữ ký và expiry/quota trước khi ghi.
- Fetch/repair qua Freenet chỉ dùng peer cục bộ `--port` (mặc định 7509); không gọi API pin/placement giả; receipt là claim có chữ ký, không phải proof-of-retrievability.
- Offer/catalog hiện là file JSON trao tay; chưa có giao thức control qua contract Freenet — ghi rõ khi bổ sung.

## Work Guidance

- Sửa CLI: chạy `node tools/media-custodian/custodian.ts --help`, smoke `status/offer/check/release` với thư mục tạm, và `pnpm --filter @freecord/media test` (custodian tests trong `tests/media/media.test.ts`).

## Verification

- `pnpm --filter @freecord/media test`; peer thật nếu sửa `check`/`catalog-repair`.

## Child DOX Index

Không có child doc.
