# contracts/freecord/ — Rust contract WASM

## Purpose

Contract Freenet (Rust, `freenet-stdlib` 0.8) lưu trạng thái cộng đồng theo scope, kiểm tra ACL/chữ ký và mã hóa dữ liệu thành viên; biên dịch thành `packages/contract-artifacts/dist/freecord.wasm`.

## Ownership

- `src/lib.rs`: định nghĩa contract, xử lý `update_state`/`get_state`/validate, phản chiếu policy và dữ liệu; `Entry::check` kiểm tổng quát theo `Spec` của kind.
- `src/kinds/mod.rs`: registry `Spec` (rows, global, owner_only, open_auth, ops, fixed_id, data_max, hook) và test tính nhất quán; `core.rs` giữ 18 kind v0.2 (hành vi không đổi); `identity.rs`, `governance.rs`, `content.rs`, `apps.rs` mỗi file một miền kind mới kèm hook validate và unit test; `ext.rs` đăng ký kind mở rộng `ext`/`ext_channel` mang record type do client định nghĩa.
- `src/tests.rs`: unit test Rust của contract.
- `Cargo.toml`: crate `freecord` (`cdylib`/`rlib`) và dependency ghim (`freenet-stdlib 0.8`, `ed25519-compact`, `serde`, `base64`); profile release nằm ở root `Cargo.toml`.

## Local Contracts

- Export WASM phải có `update_state`; `tools/scripts/contract.sh` kiểm tra điều này sau build.
- Mọi thay đổi trạng thái do owner/member ký phải xác minh chữ ký với owner key hoặc khóa tác giả đầy đủ; không tin dữ liệu client.
- Policy scope là nơi thực thi quyền đọc/ghi/deny/epoch; secret key theo epoch được bọc (box) cho từng thành viên được phép.
- Không thêm dependency mới nếu `freenet-stdlib` + std làm được; giữ `opt-level="s"`, `lto`, `strip` ở root Cargo profile để wasm nhỏ.
- Root `Cargo.toml` là workspace chứa `contracts/*`; `Cargo.lock` duy nhất ở root.
- Contract ID sinh từ hash WASM, nên giữ artifact byte-for-byte: dùng `rust-toolchain.toml` (Rust 1.101.0) và để `tools/scripts/contract.sh` remap `CARGO_HOME`; đừng đổi toolchain/remap khi không chủ đích đổi contract ID.

- Thêm kind mới chỉ bằng một dòng `Spec` + hook trong file miền tương ứng của `kinds/`; hook parse `data` bằng serde `deny_unknown_fields`, giới hạn độ dài, không panic/unwrap trên dữ liệu không tin cậy. Mọi thay đổi bảng kind đổi hash wasm và contract ID. Hook chỉ thấy một entry: ràng buộc xuyên dòng thuộc lớp model client.
- Kind mở rộng `ext` (toàn cộng đồng) và `ext_channel` (theo kênh) chở record type do client định nghĩa, member ghi qua đường ACL/policy bình thường. `data` là JSON `{"t","s","p"}`: `t` là tên record type (chữ thường/dấu chấm/`_`/`-`, 3..=64 ký tự, có dấu chấm và kết thúc `.v<chữ số>`), `s` là schema 1..=9999, `p` là payload JSON bất kỳ (độ sâu ≤ 8, serialized ≤ 4096 byte). Tiền tố `freecord.core.` bị cấm (phải dùng kind native). Entry vẫn đi đủ `Entry::check` (chữ ký, ACL, epoch, rows cap, rev/tombstone) — chỉ hook là mới.
- `Spec.evict` (mặc định `false`; chỉ `mailbox` và `group_dm` bật) cho phép merge giữ tối đa `rows` entry mới nhất theo `(t, sig)` (tie-break `(who, id)`), bỏ entry cũ thay vì từ chối; kết quả tất định, giao hoán và idempotent. `Doc::check` không áp cap số dòng cho kind `evict` (entry vượt cap bị loại khi merge). Policy `carry` vẫn lọc entry theo policy thắng trước khi eviction. Mọi entry đều có thể bị loại, kể cả `ack`/`purge` của owner. **Giới hạn đã biết:** vì `mailbox` mở cho mọi người gửi, spam entry mới hơn có thể đẩy entry cũ của owner ra khỏi hộp thư; không có cách chặn mục tiêu cụ thể ngoài thứ tự cũ-trước, nên client không được coi entry cũ (kể cả `ack`/`purge`) là bền vĩnh viễn và cần giới hạn tốc độ/kiểm tra phía client.
- `PROTOCOL: u32 = 1` (lib.rs) là phiên bản wire/protocol, giữ ở `contracts.json` chứ không đưa vào state on-chain nên bản release app có thể tăng nó mà không đổi contract key.
- Thế hệ v3 (scope vẫn `freecord.v2` để giữ logical ID/contract params ổn định): slot `v3p-<canonical u64>-<channel>` (chat) và `v3j-<canonical u64>-<channel>` (journal) được `scope()` kiểm canonical. Policy của page/journal được chấp nhận nếu owner ký trên scope của chính nó (page cũ đã deploy) **hoặc** trên channel root `(proto, owner, "chat", channel)` — nhờ đó member hợp lệ tự tạo page/journal với policy snapshot của owner khi owner offline. Entry v3 dùng chữ ký operation domain (`op`, owner, channel, policy.sig, who, id, op, t, rev, data, auth) nên cùng operation đã ký hợp lệ ở journal segment hoặc page bất kỳ; chat page cũ vẫn nhận chữ ký `entry` theo scope. Journal (`kind "journal"`, op `"op"`, 512 row/segment, data envelope `{op,id,data}` strict) lưu operation gốc; kích thước row op/journal ≤ 110000 byte (đủ cho text 64k hiện tại) và state vẫn bị chặn bởi `MAX_STATE` + byte budget phía client. Chưa có payload contract tách text >64k.
- Thêm record type mới = chỉ client (dùng `ext`/`ext_channel`); thay đổi ACL/merge/validation của kind hiện có hoặc thêm kind native = thế hệ wasm mới (đổi contract key, phải migrate).

## Work Guidance

- Chạy Rust build theo luật toàn cục (justrust/pueue), không tự compile nặng cục bộ.
- Sau khi sửa: build lại wasm bằng `bash tools/scripts/contract.sh` (hoặc `pnpm run build:wasm`) và commit artifact `packages/contract-artifacts/dist/freecord.wasm` cùng thay đổi trong `contracts/`.

## Verification

- `pnpm run contract:test` (`cargo test --workspace`, qua justrust/pueue).
- `bash tools/scripts/contract.sh` rồi `pnpm run test:contracts`.

## Child DOX Index

Không có child doc. Contract anh em `contracts/registry` (release registry) có AGENTS.md riêng ở root index.
