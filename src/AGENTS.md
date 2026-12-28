# src/ — Native binding và crypto

## Purpose

Cầu nối giữa UI/Node client và contract Freenet WASM: transport WebSocket, sinh khóa/chữ ký/mã hóa và lớp `Native` thực thi các thao tác cộng đồng.

## Ownership

- `transport.mjs`: `Transport` mở WebSocket `/v1/contract/command`, mô tả scope (blake3 wasm hash + params), đọc/ghi contract.
- `keys.mjs`: Ed25519/X25519, HKDF, AES-GCM, blake3, base64url, `scope`/`policy`/`row`, `encrypt`/`decrypt`/`pair`.
- `native.mjs`: `Native` với `call` serialize tuần tự, `create`/`accept`/`invite`/`snapshot`, `cleanSpace`, `allScopes`, policy ACL và các `op` (`send`, `edit`, `delete`, `react`, `dm`, `ban`, `deputize`, `apply`, `claim`, `page`...).
- `browser.mjs`: bundle entry cho Freenet website; tạo `globalThis.freecordClient` dùng transport cùng origin; đọc/ghi salt công khai của vault trong fragment URL `#vault=` qua cầu nối hash của shell vì iframe sandbox không có Web Storage. Khóa riêng không bao giờ nằm trong URL.

## Local Contracts

- Khóa là chuỗi base64url 43 ký tự; mọi kiểm tra quyền dùng khóa đầy đủ, không dùng member ID ngắn.
- Scope contract gồm loại chính (`guild`, `members`, `audit`, `dm`, `social`, `signals`, `presence`, `requests`, `listing`, `reports`, `moderation`, `admissions`) và scope theo kênh (`chat`, `files`, `events`, `votes`, `activity`, `calls` nếu voice/stage).
- `Native.call` không chạy song song trên cùng client; lỗi một call không làm kẹt hàng đợi.
- `create` tạo layout v1 với `history:500`, `size:64000`, `public` theo yêu cầu, khởi tạo các scope song song (`Promise.all`) và gọi callback `p.progress(done,total)` nếu có để UI báo tiến độ; một scope lỗi làm hỏng cả lời gọi; chỉ owner được `saveLayout`, `invite`, `ban`, `deputize`, `decide`.
- Invite bắt đầu `FC2.`, receipt đơn `FCA2.`; từ chối chữ ký/khóa sai hoặc tự tham gia trùng. Mã mời chứa voucher + grant của owner, không chứa khóa riêng thành viên; mỗi lần `accept` sinh seed mới nên cùng một mã mời không tạo trùng danh tính (xem River #1308).
- `snapshot` cache 45 giây, xóa cache khi contract đổi; phải giữ tương thích với shape `build()` trong `app/model.mjs`.
- Vault danh tính container: `openVault`/`createVault`/`vaultSave` dẫn xuất seed ký và khóa AES từ PBKDF2 600.000 (passphrase + salt ngẫu nhiên), lưu blob AES-GCM trong contract `audit` riêng do owner ký và tự cập nhật mỗi lần `persist`; sai passphrase hoặc thiếu contract báo lỗi, không lưu seed/passphrase vào URL.
- Không log khóa, seed, invite hay vault.

## Work Guidance

- Sửa wire format/ACL phải phối hợp `contracts/` và test `test/contract.mjs` + `test/model.test.mjs`.
- Không thêm `op` thực thi CLI chung hay xuất khóa; allowlist rõ ràng từng thao tác.

## Verification

- `npm run test:contracts` (ACL, mã hóa, invite/apply).
- `npm test`, `npm run test:integration`.

## Child DOX Index

Không có child doc.
