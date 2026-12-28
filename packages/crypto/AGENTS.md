# packages/crypto/ — Khóa, chữ ký, mã hóa và codec

## Purpose

Cung cấp nguyên hàm mật mã dùng chung (`@freecord/crypto`) cho transport, SDK và browser bundle mà không phụ thuộc package khác của Freecord.

## Ownership

- `src/codec.mjs`: `enc`/`dec` JSON UTF-8 dùng chung, không phụ thuộc gì để tránh circular dependency.
- `src/keys.mjs`: Ed25519/X25519, HKDF, AES-GCM, SHA-256, base64url, `scope`/`policy`/`row`, `encrypt`/`decrypt`/`pair`; export qua `@freecord/crypto`.
- `package.json`: export `.` → `src/keys.mjs` và `./codec` → `src/codec.mjs`.

## Local Contracts

- Khóa là chuỗi base64url 43 ký tự; mọi kiểm tra quyền dùng khóa đầy đủ, không dùng member ID ngắn.
- Scope contract gồm loại chính (`guild`, `members`, `audit`, `dm`, `social`, `signals`, `presence`, `requests`, `listing`, `reports`, `moderation`, `admissions`) và scope theo kênh (`chat`, `files`, `events`, `votes`, `activity`, `calls` nếu voice/stage).
- `keys.mjs` chỉ import `./codec.mjs`, không import `@freecord/transport` (tránh circular dependency).
- Không log khóa, seed, invite hay vault.

## Work Guidance

- Sửa wire format/ACL phải phối hợp `crates/freecord-contract/` và test `tests/contract.mjs` + `tests/model.test.mjs`.

## Verification

- `pnpm run test:contracts`, `pnpm test`, `pnpm run test:integration`.

## Child DOX Index

Không có child doc.
