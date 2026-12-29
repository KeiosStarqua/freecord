# packages/media/ — Thư viện FreeMedia v1

## Purpose

Thư viện TypeScript `@freecord/media` cài đặt protocol đính kèm FreeMedia v1: deterministic CBOR, object commitment/params, RS GF(256), AES-256-GCM/HKDF, manifest/roundtrip, transport contract bất biến (memory + Freenet), journal/cache/pin/probe/repair, export/import và custodian logic.

## Ownership

- `src/protocol.ts`: giới hạn, `FMOB` 42-byte params, `ObjectRef`, key derivation `blake3(wasmHash‖params)`, allowlist `WASM_CODE_HASH_HEX`, MIME/tên/kích thước/descriptor validation.
- `src/cbor.ts`, `src/crypto.ts`, `src/rs.ts`: codec/primitive; `src/prepare.ts`, `src/manifest.ts`, `src/reference.ts`: tạo object, manifest, reference River.
- `src/media.ts`: `FreeMedia` (prepare/upload/download/thumbnail/pin/probe/repair/export/import/commitJob); `src/transport.ts`, `src/freenet.ts`: transport; `src/store.ts`, `src/store-file.ts`: MemoryStore/FileStore/vault; `src/custodian.ts`: offer/receipt/catalog/check.
- `package.json`: exports subpath (index + protocol/cbor/reference/store/store-file/custodian/media/crypto/manifest/prepare/rs/transport/freenet); `@noble/*`, `@freenetorg/freenet-stdlib`; script `test`.

## Local Contracts

- Không thêm primitive mã hóa/finite-field tự viết mới ngoài RS GF(256) `0x11d` đã có golden vector và profile `fm-rs-gf256-v1`; crypto chỉ dùng `@noble/*` đã pin (AES-GCM, HKDF, SHA-256, Ed25519).
- Mọi object phải verify code allowlist + params + derived key + SHA-256 trước khi cache/dùng/repair. Không tin ref/salt/hash từ manifest trước khi verify.
- Private: DEK 32 B ngẫu nhiên mỗi job; domain keys HKDF `FreeMedia/v1/{manifest,data,thumbnail}`; nonce 4 zero + uint64 BE index; AAD CBOR theo spec; không ghi plaintext private vào store bền (job/descriptor private phải được vault seal khi store `persistent`).
- Manifest/ObjectRef/Descriptor dùng canonical CBOR; thứ tự field/keys nghiêm ngặt, từ chối field lạ; reference River < 4096 byte, không data URL/part mới.
- Bất biến: retry job dùng lại đúng bytes/key; nội dung/khóa đổi = job + mediaId + DEK mới. Không tự fallback từ private sang public/legacy.
- `FreenetMediaTransport.putImmutable` PUT thẳng trước, không GET trước (GET object chưa tồn tại dễ chờ/timeout 30s làm upload ảnh fail); chỉ khi PUT timeout mới GET để xác nhận state đã lưu (duplicate PUT idempotent). `rawClient` tự reconnect khi websocket đã đóng.
- `packages/media` không import `node:fs` trong entry dùng cho browser (`index.ts`); `store-file.ts` tách riêng.

## Work Guidance

- Sửa logic: chạy `pnpm --filter @freecord/media test` và `pnpm run test:media:peer` (peer cô lập, cần binary trong `.bin`).
- Đổi wasm media: build qua `bash tools/scripts/contract.sh` trong pueue group `rust`, cập nhật `WASM_CODE_HASH_HEX`, chạy `pnpm run check:freeze`. Không sửa tay wasm.
- Thêm/bớt giới hạn phải cập nhật `docs/free-media/*` và test tương ứng.

## Verification

- `node --test tests/media/*.test.ts`; `pnpm run test:media:peer`; `pnpm run test:media:peer-native` (script tổng hợp) khi sửa transport/native.

## Child DOX Index

Không có child doc.
