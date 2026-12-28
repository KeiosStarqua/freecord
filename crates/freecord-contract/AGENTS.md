# crates/freecord-contract/ — Rust contract WASM

## Purpose

Contract Freenet (Rust, `freenet-stdlib` 0.8) lưu trạng thái cộng đồng theo scope, kiểm tra ACL/chữ ký và mã hóa dữ liệu thành viên; biên dịch thành `packages/contract-artifacts/dist/freecord.wasm`.

## Ownership

- `src/lib.rs`: định nghĩa contract, xử lý `update_state`/`get_state`/validate, phản chiếu policy và dữ liệu; `Entry::check` kiểm tổng quát theo `Spec` của kind.
- `src/kinds/mod.rs`: registry `Spec` (rows, global, owner_only, open_auth, ops, fixed_id, data_max, hook) và test tính nhất quán; `core.rs` giữ 18 kind v0.2 (hành vi không đổi); `identity.rs`, `governance.rs`, `content.rs`, `apps.rs` mỗi file một miền kind mới kèm hook validate và unit test.
- `src/tests.rs`: unit test Rust của contract.
- `Cargo.toml`: crate `freecord` (`cdylib`/`rlib`) và dependency ghim (`freenet-stdlib 0.8`, `ed25519-compact`, `serde`, `base64`); profile release nằm ở root `Cargo.toml`.

## Local Contracts

- Export WASM phải có `update_state`; `tools/scripts/contract.sh` kiểm tra điều này sau build.
- Mọi thay đổi trạng thái do owner/member ký phải xác minh chữ ký với owner key hoặc khóa tác giả đầy đủ; không tin dữ liệu client.
- Policy scope là nơi thực thi quyền đọc/ghi/deny/epoch; secret key theo epoch được bọc (box) cho từng thành viên được phép.
- Không thêm dependency mới nếu `freenet-stdlib` + std làm được; giữ `opt-level="s"`, `lto`, `strip` ở root Cargo profile để wasm nhỏ.
- Root `Cargo.toml` là workspace chứa `crates/*`; `Cargo.lock` duy nhất ở root.
- Contract ID sinh từ hash WASM, nên giữ artifact byte-for-byte: dùng `rust-toolchain.toml` (Rust 1.101.0) và để `tools/scripts/contract.sh` remap `CARGO_HOME`; đừng đổi toolchain/remap khi không chủ đích đổi contract ID.

- Thêm kind mới chỉ bằng một dòng `Spec` + hook trong file miền tương ứng của `kinds/`; hook parse `data` bằng serde `deny_unknown_fields`, giới hạn độ dài, không panic/unwrap trên dữ liệu không tin cậy. Mọi thay đổi bảng kind đổi hash wasm và contract ID. Hook chỉ thấy một entry: ràng buộc xuyên dòng thuộc lớp model client.

## Work Guidance

- Chạy Rust build theo luật toàn cục (justrust/pueue), không tự compile nặng cục bộ.
- Sau khi sửa: build lại wasm bằng `bash tools/scripts/contract.sh` (hoặc `pnpm run build:wasm`) và commit artifact `packages/contract-artifacts/dist/freecord.wasm` cùng thay đổi trong `crates/`.

## Verification

- `pnpm run contract:test` (`cargo test --workspace`, qua justrust/pueue).
- `bash tools/scripts/contract.sh` rồi `pnpm run test:contracts`.

## Child DOX Index

Không có child doc.
