# packages/transport/ — Native binding và transport Freenet

## Purpose

Cầu nối giữa UI/Node client và contract Freenet WASM (`@freecord/transport`): transport WebSocket, lớp `Native` thực thi các thao tác cộng đồng và browser bootstrap.

## Ownership

- `src/transport.mjs`: `Transport` mở WebSocket `/v1/contract/command`, mô tả scope (blake3 wasm hash + params), đọc/ghi contract; re-export `enc`/`dec` từ `@freecord/crypto/codec`. Chứa `reconcilePlan` (hàm thuần merge cho reconcile).
- `src/resolver.mjs`: `Registry` (nạp/kiểm chứng `contracts.json` schema v2), `logicalId` (danh tính ổn định không phụ thuộc wasm), `keys` (địa chỉ vật lý current→legacy), `verifyPointer`/`compat` (pointer nâng cấp có chữ ký).
- `src/release.mjs`: đọc pointer phát hành mới nhất từ release registry contract (`fetchRelease`, `refreshRegistry`).
- `src/native.mjs`: `Native` với `call` serialize tuần tự, `create`/`accept`/`invite`/`snapshot`, `cleanSpace`, `allScopes`, policy ACL và các `op` (`send`, `edit`, `delete`, `react`, `dm`, `ban`, `deputize`, `apply`, `claim`, `page`...). Op toàn cục (không phụ thuộc `room`): `g-init`, `g-snapshot`, `g-send`, `g-contact`, `g-profile`, `g-lookup`. Khóa toàn cục = seed vault khi có `vaultCtx`, nếu không thì seed riêng lưu trong store dưới key `global` (Client lưu trong `identity-v2.json`), không bao giờ log. `g-init` (idempotent) tạo contract `identity`/`mailbox` (policy `write:['*']`)/`contacts` scope owner = khóa toàn cục. `g-send` kiểm tra chặn, ghi `msg` mã hóa `pair(senderSeed, mailboxOwner, mailboxOwner)` vào mailbox người nhận và bản sao gửi vào mailbox mình (tối đa 2000 byte chữ, không đính kèm); `g-contact` cập nhật `contacts` (requested|friend|blocked|none) và gửi `{k:'friend',state}` qua mailbox; `g-snapshot` giải mã mailbox (bỏ hàng không giải mã được), trả `self`, `profile`, `contacts` (suy ra friend khi cả hai bên requested/friend), `conversations`, `requests`. Profile thành viên phòng có `uid` + `link = sign(globalSeed,['link',room,memberKey])`; `snapshot` chỉ đưa `member.uid` khi chữ ký hợp lệ (`memberUid` trong `@freecord/web/model`).
- `src/delegate.mjs`: `VaultDelegate` nói chuyện với delegate `freecord-vault-delegate` (đăng ký wasm, gửi `ApplicationMessages` JSON `get|set|clear`, timeout 8 giây, tuần tự); `Transport.delegateRequest` gửi `DelegateRequest` qua `sendRequest` của stdlib 0.4.0 (chưa có API công khai) và chỉ coi lỗi host chứa `delegate` là lỗi của request này.
- `src/browser.mjs`: bundle entry cho Freenet website; import wasm từ `packages/contract-artifacts/dist/freecord.wasm`; tạo `globalThis.freecordClient` dùng transport cùng origin; đọc/ghi khóa vault `#vault=k.<token>` trong fragment URL qua cầu nối hash của shell vì iframe sandbox không có Web Storage; đọc fragment cũ (JSON danh tính hoặc salt passphrase) để tương thích/di chuyển. Mỗi lần mở/tạo vault, token còn được `rememberVaultToken` vào delegate của node; URL trống thì `recallVaultToken` lấy lại. Khóa riêng/seed không bao giờ nằm trong URL.
- `package.json`: export `.`, `./browser`, `./transport`; dependency `@freecord/crypto`, `@freecord/web`, `@freecord/contract-artifacts`, `@noble/*`, `@freenetorg/freenet-stdlib`.

## Local Contracts

- `src/native.mjs` cung cấp `mediaPut/mediaGet` (dùng `@freecord/media` `FreenetMediaTransport` + `openFreenetWs` tới websocket của peer, wasm `freecord-media-object.wasm` truyền qua constructor `mediaWasm`); snapshot thêm `config.epoch`, giữ `media` trong post/DM row; `src/browser.mjs` truyền `mediaWasm`, `@freecord/sdk` `Client` đọc artifact này.

- Scope contract dùng danh sách chính/channel như `packages/crypto/AGENTS.md`; hash wasm lấy từ artifact contract.
- `Native.call` không chạy song song trên cùng client; lỗi một call không làm kẹt hàng đợi.
- `create` tạo layout v1 với `history:500`, `size:64000`, `public` theo yêu cầu, khởi tạo các scope với tối đa 4 PUT song song (`CREATE_CONCURRENCY`; bắn hết cùng lúc làm PUT cuối vượt timeout 30 giây `Request timeout` của stdlib), mỗi scope thử lại tối đa 3 lần với lỗi timeout/disconnect, và gọi `p.progress(done,total)` nếu có. Scope lỗi hẳn thì `create` ném lỗi có `done`/`total` và giữ `this.draft` (seed, layout, scope đã xong); gọi lại `create` với cùng tên/nick/public sẽ chỉ gửi phần còn lại, đổi biểu mẫu thì tạo cộng đồng mới; chỉ owner được `saveLayout`, `invite`, `ban`, `deputize`, `decide`.
- Invite bắt đầu `FC2.`, receipt đơn `FCA2.`; từ chối chữ ký/khóa sai hoặc tự tham gia trùng. Mã mời chứa voucher + grant của owner, không chứa khóa riêng thành viên; mỗi lần `accept` sinh seed mới nên cùng một mã mời không tạo trùng danh tính (xem River #1308).
- `snapshot` cache 45 giây, xóa cache khi contract đổi; phải giữ tương thích với shape `build()` trong `apps/web/src/model.ts` (import qua `@freecord/web/model`).
- Vault danh tính container: `openAutoVault`/`createAutoVault` dùng token 43 ký tự trong fragment (`#vault=k.<token>`) với salt cố định, dẫn xuất seed ký và khóa AES qua PBKDF2 600.000, lưu blob AES-GCM trong contract `audit` riêng do owner ký và tự cập nhật mỗi lần `persist`; reload tự mở không hỏi passphrase. `createAutoVault(token)` nhận token dẫn xuất từ BIP-39 recovery phrase ở tầng web nên khôi phục phrase tìm lại đúng vault contract; tuyệt đối không đưa phrase/seed vào URL, log hay contract state. Vẫn giữ `openVault`/`createVault` cho vault passphrase cũ; sai khóa hoặc thiếu contract báo lỗi.
- Migration + reconcile contract: `Transport(url,wasm,notify,legacy,opts)` nhận danh sách hash wasm cũ (từ `packages/contract-artifacts/contracts.json`, newest first). Khi `fetch` hoặc `update` gặp "not found" ở key hiện tại, `migrate` lấy state từ key của từng hash cũ (probe tất cả thế hệ song song, vẫn chọn newest-first và ném timeout/disconnect thay vì chép state cũ do peer chập chờn), `put` sang key mới, chạy một lần cho mỗi contract và nhớ kết quả "không có" 30 giây. Khác với cũ, sau khi key hiện tại tồn tại, `reconcile` kéo các hàng chưa có ở current từ mọi thế hệ legacy (fetch song song, newest-first) vào key hiện tại bằng `update` thường để contract tự kiểm chứng chữ ký/ACL/policy — không ghi state chưa kiểm chứng, không bỏ qua contract. Reconcile chạy nền qua `kickReconcile` (hàng đợi tuần tự một scope mỗi lần) sau mỗi `read`/`update`, tối đa một lần mỗi scope mỗi `reconcileInterval` giây, lần đầu luôn chạy; không bao giờ chặn `read` vì probe contract legacy không tồn tại tốn 5–30 giây trên peer thật. Khi reconcile ghi được hàng mới thì gọi `notify(id)` để xoá cache và UI refresh; `net.flush()` đợi hết reconcile nền (test). Deterministic + idempotent (hàng trùng là no-op), an toàn tombstone (hàng đã xóa/rev cao hơn ở current không bị hồi sinh bởi hàng cũ), bỏ qua + đếm hàng bị contract từ chối, timeout/disconnect được ném lên và để checkpoint (theo scope/thế hệ `{scopeLogicalId,generationHash,done,lastRowCount}` trong `opts.store`) để lần sau retry. `Transport` lưu checkpoint qua `opts.store` dưới dạng record `{current,scopes}`; `Native` nối `opts.store` vào store danh tính dưới key riêng `reconcile` (không đụng key room 43 ký tự), gộp lại ở mọi lần `save` nên checkpoint sống sót qua phiên. `current` là hex blake3 của wasm hiện tại nên thế hệ mới start lại từ đầu; dữ liệu hỏng/thiếu bị bỏ qua, không ném; giới hạn 2000 scope (bỏ scope `last` cũ nhất). `net.migrated(id)` và `net.reconciled(id,{applied,skipped})` là hook quan sát (test).
- Danh tính ổn định: key contract vẫn là địa chỉ vật lý (blake3 wasm hash + params), nhưng `logicalId(scope)` = `fc:<protocol>:<owner>:<kind>:<slot>` là danh tính logic ổn định độc lập wasm. `Registry` nạp `contracts.json` schema v2 (chịu được file v1: protocol/minProtocol/schema mặc định 1, pointer null). `verifyPointer` xác thực pointer bằng khóa `publisher` (Ed25519 trên body đúng thứ tự `current,protocol,minProtocol,issued`); pointer không ký/sai chữ ký bị bỏ qua. `compat()` trả `ok|upgrade-available|upgrade-required` (required khi protocol < pointer.minProtocol). `Native` nhận `registry` và có `compat()`; `browser.mjs`/`@freecord/sdk` truyền nguyên `contracts.json`.
- Release registry: `src/release.mjs` `fetchRelease`/`refreshRegistry` đọc (GET một lần, không subscribe) bản ghi ký từ contract registry (`registry.release.hash` + `publisher`; wasm registry không khớp hash thì không đọc). `resolver.adopt(registry, pointer)` chỉ nhận pointer qua `verifyPointer` VÀ `issued` lớn hơn pointer đang giữ; giả/hỏng/cũ hơn trả lại registry nguyên vẹn nên không thể hạ cấp hay giả mạo. `Native` nhận `releaseWasm`; `refreshRelease()` best-effort (offline/chưa publish giữ pointer bundle) rồi trả `compat()`. Web controller gọi nền trong `checkCompat()`.
- Không log khóa, seed, invite hay vault.

- Delegate vault-token: node giữ một token mỗi website contract (origin do node chứng thực), nên mọi trình duyệt trên cùng một node dùng chung identity đó; không có đăng xuất (`forgetVaultToken` chỉ dùng cho test). Remember/recall là best-effort, lỗi không chặn app và không bao giờ log token. Đăng ký dùng cipher/nonce cố định (node 1.0 đòi 32/24 byte).

## Work Guidance

- Sửa wire format/ACL phải phối hợp `contracts/freecord/` và test `tests/contract.ts` + `tests/model.test.ts`.
- Không thêm `op` thực thi CLI chung hay xuất khóa; allowlist rõ ràng từng thao tác.
- Sửa `Native.create`: chạy `tests/native-create.test.ts` qua `pnpm test`.

## Verification

- `pnpm test` (`tests/native-create.test.ts` qua `@freecord/transport`).
- `pnpm run test:contracts` (ACL, mã hóa, invite/apply).
- `pnpm run test:migrate` (`tests/migrate.ts`: vault + cộng đồng tạo bằng wasm commit `0d9e7a3` tự xuất hiện dưới wasm hiện tại).
- `pnpm run test:integration`.

## Child DOX Index

Không có child doc.
