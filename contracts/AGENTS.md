# contracts/ — Rust contract WASM

## Purpose

Contract Freenet (Rust, `freenet-stdlib` 0.8) lưu trạng thái cộng đồng theo scope, kiểm tra ACL/chữ ký và mã hóa dữ liệu thành viên; biên dịch thành `app/freecord.wasm`.

## Ownership

- `src/lib.rs`: định nghĩa contract, xử lý `update_state`/`get_state`/validate, phản chiếu policy và dữ liệu.
- `src/tests.rs`: unit test Rust của contract.
- `Cargo.toml`, `Cargo.lock`: dependency ghim (`freenet-stdlib 0.8`, `ed25519-compact`, `serde`, `base64`).

## Local Contracts

- Export WASM phải có `update_state`; `scripts/contract.sh` kiểm tra điều này sau build.
- Mọi thay đổi trạng thái do owner/member ký phải xác minh chữ ký với owner key hoặc khóa tác giả đầy đủ; không tin dữ liệu client.
- Policy scope là nơi thực thi quyền đọc/ghi/deny/epoch; secret key theo epoch được bọc (box) cho từng thành viên được phép.
- Không thêm dependency mới nếu `freenet-stdlib` + std làm được; giữ `opt-level="s"`, `lto`, `strip` để wasm nhỏ.

## Work Guidance

- Chạy Rust build theo luật toàn cục (justrust/pueue), không tự compile nặng cục bộ.
- Sau khi sửa: build lại wasm bằng `bash scripts/contract.sh` và commit artifact `app/freecord.wasm` cùng thay đổi `contracts/`.

## Verification

- `cargo test` cho contract (qua justrust/pueue).
- `bash scripts/contract.sh` rồi `npm run test:contracts`.

## Child DOX Index

Không có child doc.
