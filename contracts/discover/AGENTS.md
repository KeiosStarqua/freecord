# contracts/discover/ — Thư mục Discover dùng chung (Rust/WASM)

## Purpose

Contract Freenet độc lập, đóng băng (`freecord-discover`) lưu thư mục công khai toàn cục các cộng đồng **Public community** do chủ phòng ký. Không phải thế hệ mới của `freecord.wasm`: không đổi contract key cộng đồng. Build ra `packages/contract-artifacts/dist/freecord-discover.wasm`.

## Ownership

- `src/lib.rs`: `Body`/`Entry` (flat, `deny_unknown_fields`), `Doc {entries}`, validate/update/summarize/delta.
- `src/tests.rs`: unit test (thứ tự field chữ ký, giả mạo, trường sai, merge không rollback, tombstone, cap 512, params).
- `Cargo.toml`: crate `freecord-discover` (lib `freecord_discover`, `cdylib`/`rlib`), dependency giống `contracts/registry`.

## Local Contracts

- Parameters = scope `["freecord.discover.v1","main"]`. Contract key = `blake3(discoverWasmHash ‖ params)`: ổn định miễn wasm này đóng băng. Hash wasm ghim ở `discover.hash` trong `contracts.json`.
- Mục Entry (thứ tự field cố định, là thứ tự ký): `v, owner, updated, name, description, category, tags, language, members, open, invite`, rồi `sig`. Chữ ký Ed25519 trên `JSON.stringify(["discover", body])` (body = Entry bỏ `sig`); Rust ký/xác minh `serde_json::to_vec(&("discover", body))` — đổi thứ tự field hoặc wrap = vỡ chữ ký.
- Ràng buộc: `v==1`; `owner` 43 base64url; `1<=updated<=2^53-1`; `name` <=72B không ký tự điều khiển, phải không-trắng khi mở (đóng cho phép rỗng); `description` <=280B không điều khiển (rỗng được); `category` trong danh sách 10; `tags` <=10 phần tử, mỗi 1..=32 `[a-z0-9-]+`; `language` rỗng hoặc 2..=8 `[a-z]+`; `members` 0..=100_000_000; mở: `invite` `FC2.` + ít nhất 1 ký tự `[A-Za-z0-9_-]+`, <=2048; đóng: `invite` = `""`; `sig` 86 base64url và phải verify đúng `owner`.
- Mỗi update gửi một `Doc` (`{"entries":[...]}`) chứa mục cần gộp; `update_state` validate từng mục (cửa sổ đến không giới hạn 512) rồi merge và cap state còn 512. Merge: một mục mới nhất mỗi `owner`, `(updated, sig)` cao hơn thắng — tombstone đóng với `updated` mới hơn chặn mục mở cũ sống lại. Mọi mục đến (kể cả đóng) đều phải validate + verify chữ ký. Invalid => `InvalidUpdate`.
- Cap: tối đa 512 mục; vượt thì giữ 512 mục `(updated, owner)` cao nhất (sort giảm dần), lưu sort tăng dần theo `owner`. State tối đa 6_000_000 byte.
- `validate_state`: params đúng, doc hợp lệ, <=512 mục, mỗi mục hợp lệ và `owner` không trùng.
- Giới hạn đã biết: thư mục mở không có chống spam/rate-limit/duyệt nội dung; cap 512 + eviction theo `updated` mới nhất. Nếu bị lạm dụng, nâng cấp sang thư mục có curated/allowlist. Mục công khai chứa mã mời `FC2.` nên ai đọc thư mục cũng vào được — UI phải cảnh báo chủ phòng khi bật Public.

## Work Guidance

- Chạy cargo qua pueue group `rust`; build artifact bằng `bash tools/scripts/contract.sh` (build thêm `-p freecord-discover`).
- Đổi bất kỳ byte nào của wasm = đổi địa chỉ thư mục; cập nhật `discover.hash` trong `contracts.json` rồi chạy `check-freeze.mjs`.

## Verification

- `cargo test -p freecord-discover` (pueue `rust`).
- `node tools/scripts/check-freeze.mjs`; `node --test tests/contracts-registry.test.ts`.

## Child DOX Index

Không có child doc.
