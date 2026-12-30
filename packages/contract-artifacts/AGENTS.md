# packages/contract-artifacts/ — Registry hợp đồng và artifact WASM

## Purpose

Nơi duy nhất giữ artifact WASM đã build (`dist/freecord.wasm`) và registry `contracts.json` schema v2 mô tả định danh protocol cho mọi thứ import `@freecord/contract-artifacts`.

## Ownership

- `dist/freecord.wasm`: artifact build từ `contracts/freecord` qua `tools/scripts/contract.sh`; được commit, không sửa tay.
- `contracts.json`: registry schema v2. `current`/`legacy[]` là hash blake3 của wasm; `protocol`/`minProtocol`/`schema` là trục phiên bản App/Protocol/Schema; `publisher` (khóa ed25519 base64url 43 ký tự) + `pointer` (upgrade pointer đã ký) cho client tự nhận biết lỗi thời.
- `dist/freecord-discover.wasm`: artifact build từ `contracts/discover` qua `contract.sh`; contract thư mục Discover dùng chung (params `["freecord.discover.v1","main"]`, mục owner ký, merge theo `(updated, sig)`, tombstone `open:false`, cap 512). Đóng băng: `contracts.json` `discover.hash` là blake3 của nó, `check-freeze` và `tests/contracts-registry.test.ts` đối chiếu. Không phải thế hệ của `freecord.wasm`.
- `dist/freecord-registry.wasm`: artifact release registry build từ `contracts/registry` (cùng `contract.sh`); `contracts.json` `release.hash` là blake3 của nó, `sign-pointer.mjs` ghi giá trị này. Đóng băng: đổi byte = đổi địa chỉ registry.
- `dist/freecord-vault-delegate.wasm`: artifact delegate vault-token build từ `contracts/vault-delegate` (cùng `contract.sh`), nhúng vào `packages/transport/src/browser.ts`; không có trong `contracts.json`/`check:freeze`. Đổi byte = đổi delegate key = token đã lưu mất.
- `dist/freecord-preserve-delegate.wasm`: artifact delegate preserve-history build từ `contracts/preserve-delegate` (cùng `contract.sh`), nhúng vào `packages/transport/src/browser.ts`; không có trong `contracts.json`/`check:freeze`. Delegate chỉ lưu/đọc contract instance id (GET/SUBSCRIBE, không PUT); đổi byte = đổi delegate key = danh sách scope đã đăng ký mất (client tự sync lại khi enable/refresh). Không đổi byte tùy tiện sau khi phát hành; không sửa tay.
- `dist/freecord-media-object.wasm`: contract bất biến FreeMedia v1 build từ `contracts/media-object` (cùng `contract.sh`); export `./freecord-media-object.wasm`; `check:freeze` đối chiếu blake3 với `WASM_CODE_HASH_HEX` trong `packages/media/src/protocol.ts` (hiện `0ec077312ec9305646932a55485299c5b26efa7c966ff2d29779eacd6d276f7b`). Đổi byte = đổi object key/allowlist; không sửa tay.
- `package.json`: export `./freecord.wasm` → `./dist/freecord.wasm`, `./freecord-discover.wasm` → `./dist/freecord-discover.wasm`, `./freecord-registry.wasm`, `./freecord-vault-delegate.wasm`, `./freecord-preserve-delegate.wasm`, `./freecord-media-object.wasm` và `./contracts.json` → `./contracts.json`. KHÔNG có script `build` — build wasm là việc tường minh của người chạy (`pnpm run build:contract`), không nằm trong `turbo run build`.

## Local Contracts

- `current` luôn bằng `blake3(dist/freecord.wasm)`; `check-freeze.mjs` và `tests/contracts-registry.test.ts` bắt lệch.
- Hash không được vừa là `current` vừa nằm trong `legacy[]`; legacy không trùng lặp, newest first.
- `discover.hash` phải khớp blake3 của `dist/freecord-discover.wasm`; đổi wasm Discover = đổi địa chỉ thư mục (mục cũ vẫn ở địa chỉ cũ, client đọc địa chỉ mới).
- `pointer.body` giữ thứ tự key cố định `current, protocol, minProtocol, issued` để `verify` khớp `enc` (chữ ký trên JSON text).
- Nếu `release` có mặt thì `release.hash` phải khớp `dist/freecord-registry.wasm` và `publisher` phải hợp lệ (`check-freeze.mjs` bắt lệch).
- Schema v2 tương thích ngược: thêm field không làm hỏng transport/sdk (chúng chỉ đọc `legacy`).

## Work Guidance

- Đổi wasm: `FREECORD_NEW_GENERATION=1 pnpm run release:contract`, rồi làm đủ các bước in ra; kết thúc bằng `sign-pointer.mjs`.
- Ký pointer: `FREECORD_PUBLISHER_SEED=<seed> node tools/scripts/sign-pointer.mjs`; seed không vào argv/log/git.

## Verification

- `pnpm run check:freeze`; `node --test tests/contracts-registry.test.ts`.

## Child DOX Index

Không có child doc.
