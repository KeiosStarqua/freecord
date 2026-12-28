# contracts/registry/ — Release registry contract (Rust/WASM)

## Purpose

Contract Freenet nhỏ (`freecord-registry`) lưu **một bản ghi phát hành do publisher ký**: hash wasm dữ liệu mới nhất, `protocol`, `minProtocol`, `issued`. Client Freecord cũ đọc nó để biết đã có bản mới mà không cần tải bản mới trước. Build ra `packages/contract-artifacts/dist/freecord-registry.wasm`.

## Ownership

- `src/lib.rs`: `Body {current, protocol, minProtocol, issued}`, `Release {body, sig}`, validate/update/summarize/delta.
- `src/tests.rs`: unit test (chữ ký, trường sai, merge không rollback, entry point).
- `Cargo.toml`: crate `freecord-registry` (lib `freecord_registry`, `cdylib`/`rlib`), dependency giống `contracts/freecord`.

## Local Contracts

- Parameters = khóa công khai publisher (chuỗi JSON 43 ký tự base64url). Contract key = `blake3(registryWasmHash ‖ params)`: ổn định miễn wasm này đóng băng và publisher không đổi.
- Chữ ký Ed25519 trên JSON text của `body` theo thứ tự field cố định `current, protocol, minProtocol, issued`, khớp `sign`/`verify` trong `@freecord/crypto` và `pointer` trong `contracts.json`. Đổi thứ tự field = vỡ chữ ký.
- Ràng buộc: `current` là hex64 chữ thường, `1 <= minProtocol <= protocol`, `1 <= issued <= 2^53-1`, `sig` 86 ký tự.
- Merge: `issued` cao hơn thắng, hòa thì so `sig`; bản cũ hơn không bao giờ thay bản mới (chống rollback); bản giả/sai khóa là lỗi chứ không bị bỏ qua im lặng.
- Giới hạn đã biết: không có xoay khóa publisher; mất/lộ khóa publisher = phải phát hành registry mới (địa chỉ mới) và client mới. Không ép được client quá cũ (chưa có registry reader) ngừng ghi contract cũ.
- Đổi bất kỳ byte nào của wasm này đổi địa chỉ registry, mọi client đã phát hành mất khả năng thấy bản mới: coi như đóng băng. Không thêm dependency; giữ profile release ở root.

## Work Guidance

- Chạy cargo qua pueue group `rust`; build artifact bằng `bash tools/scripts/contract.sh` (build cả hai wasm).
- Sau khi đổi wasm (hiếm): cập nhật `release.hash` bằng `sign-pointer.mjs` và `check:freeze`.

## Verification

- `cargo test -p freecord-registry` (pueue `rust`).
- `pnpm run test:release` (peer cục bộ: chữ ký JS ↔ WASM, no-rollback, giả mạo, client cũ phát hiện bản mới).

## Child DOX Index

Không có child doc.
