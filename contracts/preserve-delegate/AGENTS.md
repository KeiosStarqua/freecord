# contracts/preserve-delegate/ — Preserve delegate (Rust/WASM)

## Purpose

Delegate Freenet (`freecord-preserve-delegate`) lưu danh sách contract instance ID (base58) mà website Freecord muốn giữ, theo từng app origin (`MessageOrigin::WebApp`). Manifest khai báo `Background` + wakeup `preserve = 3600`; mỗi lần `WakeupFired { tag: b"preserve" }` delegate phát tối đa 64 cặp `GetContractRequest` + `SubscribeContractRequest` (có con trỏ secret `freecord.preserve.cursor.v1` xoay vòng khi >64 id để mọi contract đều được ghé qua) để node tải/đăng ký lại contract. Delegate chỉ giữ ID, không giữ state/khóa, không thể PUT.

## Ownership

- `src/lib.rs`: `handle` (logic thuần qua trait `Secrets`) và `wakeup_requests`; `PreserveDelegate` (`#[delegate(manifest(...))]`, nối `DelegateCtx`).
- `src/tests.rs`: unit test không cần runtime host (map trong bộ nhớ).
- `Cargo.toml`: crate `freecord-preserve-delegate`, ghim `freenet-stdlib = "=0.12.2"` (features `contract`); feature rỗng `freenet-main-delegate`/`trace`.

## Local Contracts

- Giao thức: `ApplicationMessage.payload` JSON UTF-8 <= 16384 byte, `#[serde(deny_unknown_fields)]`: `{"op":"get"}` → `{"ok":true,"scopes":[...]}` (đã sort/unique, `[]` nếu chưa có); `{"op":"set","scopes":[...]}` → `{"ok":true}`; `{"op":"clear"}` → `{"ok":true}`. Lỗi → `{"ok":false,"error":"origin|size|request|scope|store"}` (không chứa nội dung request/scope). Trả lời `processed=true`, giữ nguyên `context`.
- Scope: tối đa 256/app, chuỗi base58 32..44 ký tự `[1-9A-HJ-NP-Za-km-z]`. `set` với `scopes` rỗng gỡ app khỏi registry. Tối đa 64 app, vượt → `store`.
- Secret: scopes của app ở key `freecord.preserve.scopes.v1:` ‖ bytes `ContractInstanceId` (giá trị JSON array chuỗi đã sort/unique, rỗng thì xóa); registry app ở `freecord.preserve.apps.v1` (JSON array hex của app id bytes). `clear` xóa cả hai. Secret hỏng/mất khi đọc coi như rỗng, bỏ qua entry lỗi khi wakeup.
- Origin khác `WebApp` bị từ chối, không đụng secret.
- Không panic trên input không tin cậy; không log secret/payload; không unsafe.
- Đổi byte nào của wasm đổi delegate key: coi như đóng băng sau khi phát hành; không đổi version dependency.

## Work Guidance

- Chạy cargo qua pueue group `rust` (toolchain ghim 1.101.0, target wasm32-unknown-unknown).
- Không sửa `contracts/vault-delegate` hay bất kỳ wasm/`contracts.json` hiện có.

## Verification

- `cargo test -p freecord-preserve-delegate`
- `cargo clippy -p freecord-preserve-delegate --all-targets -- -D warnings`
- `cargo build --release --locked --target wasm32-unknown-unknown -p freecord-preserve-delegate`

## Child DOX Index

Không có child doc.
