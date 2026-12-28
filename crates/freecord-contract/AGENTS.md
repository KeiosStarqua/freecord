# crates/freecord-contract/ — Rust contract WASM

## Purpose

Contract Freenet (Rust, `freenet-stdlib` 0.8) lưu trạng thái cộng đồng theo scope, kiểm tra ACL/chữ ký và mã hóa dữ liệu thành viên; biên dịch thành `packages/contract-artifacts/dist/freecord.wasm`.

## Ownership

- `src/lib.rs`: định nghĩa contract, xử lý `update_state`/`get_state`/validate, phản chiếu policy và dữ liệu.
- `src/tests.rs`: unit test Rust của contract.
- `Cargo.toml`: crate `freecord` (`cdylib`/`rlib`) và dependency ghim (`freenet-stdlib 0.8`, `ed25519-compact`, `serde`, `base64`); profile release nằm ở root `Cargo.toml`.

## Local Contracts

- Export WASM phải có `update_state`; `tools/scripts/contract.sh` kiểm tra điều này sau build.
- Mọi thay đổi trạng thái do owner/member ký phải xác minh chữ ký với owner key hoặc khóa tác giả đầy đủ; không tin dữ liệu client.
- Policy scope là nơi thực thi quyền đọc/ghi/deny/epoch; secret key theo epoch được bọc (box) cho từng thành viên được phép.
- Không thêm dependency mới nếu `freenet-stdlib` + std làm được; giữ `opt-level="s"`, `lto`, `strip` ở root Cargo profile để wasm nhỏ.
- Root `Cargo.toml` là workspace chứa `crates/*`; `Cargo.lock` duy nhất ở root.
- Contract ID sinh từ hash WASM, nên giữ artifact byte-for-byte: dùng `rust-toolchain.toml` (Rust 1.101.0) và để `tools/scripts/contract.sh` remap `CARGO_HOME`; đừng đổi toolchain/remap khi không chủ đích đổi contract ID.

## Work Guidance

- Chạy Rust build theo luật toàn cục (justrust/pueue), không tự compile nặng cục bộ.
- Sau khi sửa: build lại wasm bằng `bash tools/scripts/contract.sh` (hoặc `pnpm run build:wasm`) và commit artifact `packages/contract-artifacts/dist/freecord.wasm` cùng thay đổi trong `crates/`.

## Verification

- `pnpm run contract:test` (`cargo test --workspace`, qua justrust/pueue).
- `bash tools/scripts/contract.sh` rồi `pnpm run test:contracts`.

## Child DOX Index

Không có child doc.
