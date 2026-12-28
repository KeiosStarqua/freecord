# apps/web/ — Client UI và model

## Purpose

Chứa ứng dụng web loopback (`@freecord/web`) viết bằng TanStack Start (`@tanstack/react-start`, `@tanstack/react-router`, React 19, Vite 8, route TypeScript) ở chế độ SPA (`spa.enabled`), nguồn trong `src/`: chiếu trạng thái từ snapshot contract, hiển thị, điều khiển chat/voice và vault mã hóa phía trình duyệt. `src/model.ts` cũng được export qua `@freecord/web/model` cho transport, SDK, lab và test.

## Ownership

- `src/model.ts`: `pack`/`unpack`, `defaults`, `validId`, `attachment`, `canPost`, `build` — chiếu snapshot thành state UI, dùng chung với `packages/transport/src/native.mjs` và `packages/sdk/src/integrations.mjs`.
- `src/app/App.tsx`, `src/app/controller.ts`: UI React và controller state/action (đã chuyển từ `main.mjs` cũ; `main.mjs` và `index.html` cũ đã xóa): điều hướng, form, chat, upload, thông báo, tìm kiếm, gọi `globalThis.freecordClient` hoặc API `/api`.
- `src/compat.ts`: ánh xạ thuần (không DOM/React) từ kết quả `Native.compat()` (`ok`/`upgrade-available`/`upgrade-required`) sang banner UI: trạng thái hiển thị, `role` (`status`/`alert`), câu thông báo và cờ `blockSend` chặn gửi. Không phụ thuộc trình duyệt nên kiểm thử đơn giản bằng unit test.
- `src/routes/__root.tsx`: shell tài liệu/head và link CSS `tokens` → `tailwind` → `ui` qua Vite `?url`; `src/routes/index.tsx`: route ứng dụng.
- `src/routes/session.ts`, `src/routes/api.ts`, `src/routes/changes.ts`: server route TanStack Start cho `GET /session`, `POST /api` (token `X-Freecord`, ETag/304, giới hạn 160000 byte) và `GET /changes` (SSE). `src/server/context.ts` giữ context từng instance qua Start request context `{freecord}` hoặc env fallback và guard Host/Origin/Sec-Fetch-Site; `src/server.ts` bọc Start entry thêm security headers.
- `src/native-boot.ts`, `src/native-boot-container.ts`, `vite.config.ts`: loopback dùng boot rỗng, container (`FREECORD_CONTAINER=1`) alias `#native-boot` sang `native-boot-container.ts` (import `@freecord/transport/browser`). Plugin Vite `freecord-raw-wasm` nạp `dist/freecord.wasm` dạng `Uint8Array`; build loopback ghi `dist` (client + `dist/server/server.js`), build container ghi `dist-container`.
- `src/view.ts`: escape HTML, grammar markup giới hạn, avatar/thẻ, poll và các helper form (`fieldInput`/`fieldArea`/`fieldCheck`/`fieldSelect`/`iconList`).
- `src/voice.ts`: class `Voice` WebRTC mesh, signaling qua record contract, âm thanh/camera/chia sẻ màn hình.
- `src/vault.ts`: vault hồ sơ dùng BIP-39 24 từ (`@scure/bip39`, 256-bit entropy), dẫn xuất khóa theo domain bằng HKDF-SHA256 từ BIP-39 seed; backup `version: 4` (`freecord-encrypted-vault`) dùng Argon2id (`@noble/hashes`) + AES-256-GCM, không chứa passphrase/mnemonic/seed/private key. `migrateV3` giải mã backup v3 cũ rồi đóng gói v4 mà giữ nguyên khóa công khai; `restore` từ chối ciphertext bị sửa hoặc sai recovery phrase.
- `src/tailwind.css`, `src/ui.css`, `src/icons.ts`, `public/*.svg`, `public/install.webmanifest`: CSS/tài nguyên (`src/tailwind.css`, `src/ui.css`); `src/icons.ts` là bộ Lucide nhúng sẵn. Biến CSS và theme Tailwind đến từ `@freecord/design-tokens` (`/css` và `/tailwind`; không còn `src/tokens.css`; sửa `packages/design-tokens/src/tokens.ts` rồi chạy `pnpm --filter @freecord/design-tokens build`). `styles/tailwind.css` là nguồn Tailwind chỉ `@import` theme token (không khai báo giá trị), scan `src/**/*.{jsx,ts,tsx}` (không còn `index.html`); chạy `pnpm --filter @freecord/web build:css` (hoặc `dev:css` để watch) để sinh `src/tailwind.css` đã commit, không sửa tay output. CSS nạp theo thứ tự `tokens` → `tailwind` → `ui` trong `src/routes/__root.tsx`; `ui.css` nằm trong `@layer legacy` (thấp hơn `utilities`) nên utility Tailwind thắng luật cũ, còn preflight tạm bỏ cho tới khi `ui.css` được chuyển hết. WASM artifact nằm ở `packages/contract-artifacts/dist/freecord.wasm`, không sửa tay.
- `package.json`: tên `@freecord/web`, export `./model`, script `dev` (`vite dev`, host `127.0.0.1`, cổng mặc định 8788 hoặc `PORT`), `build` (`build:css` + `vite build`), `build:css`/`dev:css` (Tailwind) và `test` (`tests/model.test.mjs`, `tests/vault.test.mjs`).

## Local Contracts

- `dialog` khoá nút submit và khôi phục nhãn gốc ở `finally`; lỗi hiện thành `.form-error` ngay trong hộp thoại (không chỉ toast) và nếu lỗi có `done` (tạo cộng đồng dở dang) nút đổi thành `Retry`. Khi tạo cộng đồng, `progress(done,total)` cập nhật thanh `.progress` (`n of total`, `Almost done…`) để người dùng thấy tiến độ trên peer thật; bấm Retry với cùng biểu mẫu sẽ tiếp tục phần còn lại.
- `boot()` mặc định nuốt lỗi (hiện ở màn welcome/toast). Callback hộp thoại restore phải gọi `boot(undefined, true)` (strict, ném lại lỗi) để `submitModal` hiện lỗi trong `.form-error`; nếu vault mở được mà không có phòng nào thì ném lỗi thay vì đóng hộp thoại im lặng.
- `unpack` phải fallback plain text thành `{k:'post',c:'general',text}`; mọi object hợp lệ có `k` dạng chuỗi.
- Chỉ nhận file an toàn qua `attachment`: data URL ảnh/audio/octet-stream (không SVG/JS/URL ngoài), độ dài < 710000; `resolveFile` ráp `part` tối đa 16 mảnh cùng khóa tác giả đầy đủ.
- Quyền: `canPost` xét owner, timeout, announcement, `c.write`; không dùng member ID ngắn cho quyết định bảo mật (DM trùng ID bị bỏ).
- UI tiếng Anh, không tài nguyên ngoài; CSP của `tools/dev-server/server.mjs` giữ chính sách chặt và thêm sha256 hash cho inline bootstrap script của shell framework.
- Liên kết mời local là `location.origin + '/?invitation=' + encodeURIComponent(code)`; trong website container (`location.pathname` khớp `/v1/contract/web/<key>/`) là `https://freenet.org/open#<key>/?invitation=...` để `/open` giữ link local-only. `readInviteUrl` đọc `?invitation=` (và `#invite=` cũ), chỉ xóa đúng tham số `invitation` khỏi URL (giữ `__sandbox=1`), kiểm tra `FC2.`/độ dài rồi mở hộp thoại Join điền sẵn mã.
- Mỗi lần `accept` phải sinh `seed`/khóa thành viên mới phía người nhận; mã mời chỉ chứa voucher chứ không chứa khóa riêng của thành viên (tránh lỗi chia sẻ danh tính kiểu River #1308).
- Trong website container (`native`), khóa riêng được mã hóa và lưu trong contract Freenet riêng; fragment `#vault=k.<token>` chỉ giữ token vault dẫn xuất từ recovery phrase (không bao giờ chứa phrase/seed) nên reload tự khôi phục rooms. Fragment cũ (JSON danh tính hoặc salt vault passphrase) vẫn được đọc; JSON cũ tự di chuyển sang contract vault. Khi vault danh tính được tạo tự động (tạo/tham gia/claim/khôi phục/di chuyển), Freecord sinh recovery phrase BIP-39 24 từ, tạo backup v4 mã hóa bằng Argon2id + AES-GCM (không chứa phrase/khóa trong JSON) và hiện phrase dạng lưới 24 từ có thể copy/download. Khôi phục hỗ trợ cả recovery phrase (tìm vault contract theo token dẫn xuất) lẫn file backup v4 + phrase; hộp thoại "Open identity file" không bắt buộc file — để trống file thì chỉ cần phrase (tương đương "Use recovery phrase"); backup v3 cũ tự migrate sang v4 khi mở file. Không có hộp thoại hỏi passphrase.
- Mọi chỗ render nội dung người dùng phải qua `esc`/`rich` của `view.ts`.
- Hub DM: sidebar DM có ô `#dm-search` lọc thành viên (không gọi API), nút `friends` mở màn Friends trong `#chat` (ẩn `#composer` qua `controller.friendsView`), tab Online/All/Pending/Add Friend lọc client-side từ `m.friends`; `#friend-search` lọc danh sách tại chỗ (chỉ thay `#friends-body`, không re-render mất focus), `#dm-list-items` cập nhật tương tự khi gõ. Yêu cầu bạn bè/đồng ý/rút vẫn qua record `friend` trong DM sẵn có (không đổi wire format); nút `+` (`new-dm`) mở hộp thoại chọn thành viên, giữ `group` (tạo phòng mã hóa mới) trong đó. Right panel `#people` ở chế độ Friends là Active Now (voice sessions từ `m.sessions` + thành viên online).
- Mọi ô nhập/hiển thị recovery phrase hay passphrase dùng chung `secretField`/`secretWords` trong `view.ts` (ẩn mặc định, nút hiện/ẩn `secret-toggle`, dán giữ khoảng trắng); không tự tạo input mật riêng.
- Banner lỗi thời khách (`compat`): khi `Native.compat()` trả `upgrade-available` thì hiện banner nhẹ ở đỉnh shell (dismiss được, `role="status"`); khi `upgrade-required` thì banner chặn không dismiss được (`role="alert"`), vô hiệu composer (placeholder "Update required to send messages", ngữ cảnh "Update required to keep sending messages") và `send()` ném lỗi rõ ràng, vẫn giữ đọc/navigation. Kiểm tra `compat()` một lần lúc khởi động và mỗi lần kết nối lại peer; chỉ bật khi dùng native (loopback không có `compat()`).
- Feature UI mới viết bằng utility Tailwind v4 với theme token (`bg-bg`, `text-sub`, `border-border`, `p-12`, `rounded-2xl`, `text-md`, breakpoint `mobile:`/`compact:`/`medium:`/`wide:`); không thêm luật mới vào `ui.css`. Khi sửa màn hình cũ, chuyển dần CSS tương ứng sang utility thay vì mở rộng `ui.css`; xoá luật legacy khi đã chuyển xong và rebuild `src/tailwind.css`.
- Mọi hành động bất đồng bộ trong hộp thoại (restore, tạo/tham gia, claim, lookup…) phải có trạng thái loading: nút submit disabled + nhãn đang chạy (`Restoring…`, `Creating…`), và `modalProgress` hiện thanh tiến độ kèm câu mô tả bước (`done: null` = thanh indeterminate khi không biết tổng bước). Không để người dùng nhìn hộp thoại im lặng khi peer Freenet đang chậm (tới ~1 phút).
- Khi thêm/sửa/rà soát UI, agent phải nạp skill thiết kế trước khi code: `impeccable` (hierarchy, state loading/empty/error, motion, copy, accessibility) và `scannable-ui-design` (scan nhanh, nhóm, căn lề), rồi mới áp dụng; kiểm đủ các state (idle, loading, success, error, disabled) cho mỗi tương tác.
- Tuân thủ Apple HIG khi thêm/sửa màn hình; icon mới giữ Lucide cho tới khi có yêu cầu chuyển Phosphor.

## Work Guidance

- Sửa model/chiếu dữ liệu: chạy `tests/model.test.mjs` trước; không nhân bản logic giữa `src/model.ts` và `packages/transport/src/native.mjs`.
- Sửa UI/voice: kiểm bằng `pnpm run test:browser`; sửa luồng website shell thì thêm `pnpm run test:container`.
- Đổi class Tailwind trong `src/**/*.{jsx,ts,tsx}`: chạy `pnpm --filter @freecord/web build:css` và commit `src/tailwind.css`; `pnpm run build:web` build container SPA (`FREECORD_CONTAINER=1`) rồi nội tuyến `apps/web/dist-website/index.html` (gitignored; `scripts/build-website.ts`).

## Verification

- `pnpm test` (model qua `@freecord/web` trong turbo).
- `pnpm run test:browser` (UI, voice, layout).
- `pnpm run test:container` (bundle website chạy trong Freenet iframe).

## Child DOX Index

Không có child doc.
