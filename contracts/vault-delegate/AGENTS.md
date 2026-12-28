# contracts/vault-delegate/ — Vault-token delegate (Rust/WASM)

## Purpose

Delegate Freenet (`freecord-vault-delegate`) giữ **token vault 43 ký tự** trong secret store của node, để website Freecord (iframe sandbox không có Web Storage) tự mở lại identity khi người dùng vào URL trống, không cần fragment `#vault=k.<token>`. Build ra `packages/contract-artifacts/dist/freecord-vault-delegate.wasm`.

## Ownership

- `src/lib.rs`: `handle` (logic thuần qua trait `Secrets`) và `VaultDelegate` (`#[delegate]`, nối `DelegateCtx`).
- `src/tests.rs`: unit test không cần runtime host (map trong bộ nhớ).
- `Cargo.toml`: crate `freecord-vault-delegate`; feature rỗng `freenet-main-delegate`/`trace` chỉ để macro `#[delegate]` không báo cfg lạ.

## Local Contracts

- Giao thức: `ApplicationMessage.payload` là JSON UTF-8 <= 256 byte. `{"op":"get"}` → `{"ok":true,"token":"…"|null}`; `{"op":"set","token":"<43 [A-Za-z0-9_-]>"}` → `{"ok":true}`; `{"op":"clear"}` → `{"ok":true}`. Lỗi → `{"ok":false,"error":"origin|size|request|token|store"}` (không bao giờ chứa token/request). Trả lời `processed=true`, giữ nguyên `context`.
- Secret key = `freecord.vault.token.v1:` ‖ bytes `ContractInstanceId` của `MessageOrigin::WebApp`. Origin khác `WebApp` (None, Delegate) bị từ chối, không đụng secret; mỗi website contract chỉ thấy token của chính nó.
- Không panic trên input không tin cậy; không log token.
- Đổi byte nào của wasm đổi delegate key, token đã lưu mất (người dùng phải nhập lại recovery phrase): coi như đóng băng. Không đổi version dependency.

## Work Guidance

- Chạy cargo qua pueue group `rust`, dùng `~/.cargo/bin` (toolchain ghim); build artifact bằng `bash tools/scripts/contract.sh`. `freecord.wasm` và `freecord-registry.wasm` phải giữ nguyên hash.

## Verification

- `cargo test -p freecord-vault-delegate`, `cargo clippy -p freecord-vault-delegate --all-targets -- -D warnings` (pueue `rust`).

## Child DOX Index

Không có child doc.
