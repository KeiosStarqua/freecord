# apps/web/ — Client UI và model

## Purpose

Chứa ứng dụng web loopback (`@freecord/web`): chiếu trạng thái từ snapshot contract, hiển thị, điều khiển chat/voice và vault mã hóa phía trình duyệt. `src/model.mjs` cũng được export qua `@freecord/web/model` cho transport, SDK, lab và test.

## Ownership

- `src/model.mjs`: `pack`/`unpack`, `defaults`, `validId`, `attachment`, `canPost`, `build` — chiếu snapshot thành state UI, dùng chung với `packages/transport/src/native.mjs` và `packages/sdk/src/integrations.mjs`.
- `src/main.mjs`: điều hướng, form, chat, upload, thông báo, tìm kiếm, gọi `globalThis.freecordClient` hoặc API `/api`.
- `src/view.mjs`: escape HTML, grammar markup giới hạn, avatar/thẻ, poll.
- `src/voice.mjs`: class `Voice` WebRTC mesh, signaling qua record contract, âm thanh/camera/chia sẻ màn hình.
- `src/vault.mjs`: vault hồ sơ dùng BIP-39 24 từ (`@scure/bip39`, 256-bit entropy), dẫn xuất khóa theo domain bằng HKDF-SHA256 từ BIP-39 seed; backup `version: 4` (`freecord-encrypted-vault`) dùng Argon2id (`@noble/hashes`) + AES-256-GCM, không chứa passphrase/mnemonic/seed/private key. `migrateV3` giải mã backup v3 cũ rồi đóng gói v4 mà giữ nguyên khóa công khai; `restore` từ chối ciphertext bị sửa hoặc sai recovery phrase.
- `index.html`, `src/tokens.css`, `src/tailwind.css`, `src/ui.css`, `src/icons.mjs`, `public/*.svg`, `public/install.webmanifest`: shell và tài nguyên tĩnh; `src/icons.mjs` là bộ Lucide nhúng sẵn. `src/tokens.css` là CSS sinh tự động từ `@freecord/design-tokens` (không sửa tay; sửa `packages/design-tokens/src/tokens.ts` rồi chạy `pnpm --filter @freecord/design-tokens build`). `styles/tailwind.css` là nguồn Tailwind (theme map sang biến token); chạy `pnpm --filter @freecord/web build:css` (hoặc `dev:css` để watch) để sinh `src/tailwind.css` đã commit, không sửa tay output. `index.html` nạp `/tokens.css`, `/tailwind.css` rồi `/ui.css`; `ui.css` nằm trong `@layer legacy` (thấp hơn `utilities`) nên utility Tailwind thắng luật cũ, còn preflight tạm bỏ cho tới khi `ui.css` được chuyển hết. WASM artifact nằm ở `packages/contract-artifacts/dist/freecord.wasm`, không sửa tay.
- `package.json`: tên `@freecord/web`, export `./model`, script `dev` (qua `@freecord/dev-server`), `build:css`/`dev:css` (Tailwind) và `test` (`tests/model.test.mjs`).

## Local Contracts

- `dialog` khoá nút submit và khôi phục nhãn gốc ở `finally`; lỗi hiện thành `.form-error` ngay trong hộp thoại (không chỉ toast) và nếu lỗi có `done` (tạo cộng đồng dở dang) nút đổi thành `Retry`. Khi tạo cộng đồng, `progress(done,total)` cập nhật thanh `.progress` (`n of total`, `Almost done…`) để người dùng thấy tiến độ trên peer thật; bấm Retry với cùng biểu mẫu sẽ tiếp tục phần còn lại.
- `unpack` phải fallback plain text thành `{k:'post',c:'general',text}`; mọi object hợp lệ có `k` dạng chuỗi.
- Chỉ nhận file an toàn qua `attachment`: data URL ảnh/audio/octet-stream (không SVG/JS/URL ngoài), độ dài < 710000; `resolveFile` ráp `part` tối đa 16 mảnh cùng khóa tác giả đầy đủ.
- Quyền: `canPost` xét owner, timeout, announcement, `c.write`; không dùng member ID ngắn cho quyết định bảo mật (DM trùng ID bị bỏ).
- UI tiếng Anh, không inline script, không tài nguyên ngoài (CSP của `tools/dev-server/server.mjs`); route tĩnh cố định `/[A-Za-z0-9_-]+\.(mjs|css|html|svg|webp|webmanifest)` ánh xạ `.mjs`/`.css` vào `src/` và `.svg`/`.webmanifest` vào `public/`.
- Liên kết mời local là `location.origin + '/?invitation=' + encodeURIComponent(code)`; trong website container (`location.pathname` khớp `/v1/contract/web/<key>/`) là `https://freenet.org/open#<key>/?invitation=...` để `/open` giữ link local-only. `readInviteUrl` đọc `?invitation=` (và `#invite=` cũ), chỉ xóa đúng tham số `invitation` khỏi URL (giữ `__sandbox=1`), kiểm tra `FC2.`/độ dài rồi mở hộp thoại Join điền sẵn mã.
- Mỗi lần `accept` phải sinh `seed`/khóa thành viên mới phía người nhận; mã mời chỉ chứa voucher chứ không chứa khóa riêng của thành viên (tránh lỗi chia sẻ danh tính kiểu River #1308).
- Trong website container (`native`), khóa riêng được mã hóa và lưu trong contract Freenet riêng; fragment `#vault=k.<token>` chỉ giữ token vault dẫn xuất từ recovery phrase (không bao giờ chứa phrase/seed) nên reload tự khôi phục rooms. Fragment cũ (JSON danh tính hoặc salt vault passphrase) vẫn được đọc; JSON cũ tự di chuyển sang contract vault. Khi vault danh tính được tạo tự động (tạo/tham gia/claim/khôi phục/di chuyển), Freecord sinh recovery phrase BIP-39 24 từ, tạo backup v4 mã hóa bằng Argon2id + AES-GCM (không chứa phrase/khóa trong JSON) và hiện phrase dạng lưới 24 từ có thể copy/download. Khôi phục hỗ trợ cả recovery phrase (tìm vault contract theo token dẫn xuất) lẫn file backup v4 + phrase; backup v3 cũ tự migrate sang v4 khi mở file. Không có hộp thoại hỏi passphrase.
- Mọi chỗ render nội dung người dùng phải qua `esc`/`rich` của `view.mjs`.
- Feature UI mới viết bằng utility Tailwind v4 với theme token (`bg-bg`, `text-sub`, `border-border`, `p-12`, `rounded-2xl`, `text-md`, breakpoint `mobile:`/`compact:`/`medium:`/`wide:`); không thêm luật mới vào `ui.css`. Khi sửa màn hình cũ, chuyển dần CSS tương ứng sang utility thay vì mở rộng `ui.css`; xoá luật legacy khi đã chuyển xong và rebuild `src/tailwind.css`.
- Tuân thủ Apple HIG khi thêm/sửa màn hình; icon mới giữ Lucide cho tới khi có yêu cầu chuyển Phosphor.

## Work Guidance

- Sửa model/chiếu dữ liệu: chạy `tests/model.test.mjs` trước; không nhân bản logic giữa `src/model.mjs` và `packages/transport/src/native.mjs`.
- Sửa UI/voice: kiểm bằng `pnpm run test:browser`; sửa luồng website shell thì thêm `pnpm run test:container`.
- Đổi class Tailwind trong `src/*.mjs`/`index.html`: chạy `pnpm --filter @freecord/web build:css` và commit `src/tailwind.css`; `pnpm run build:web` lấy bản đã build để nội tuyến website.

## Verification

- `pnpm test` (model qua `@freecord/web` trong turbo).
- `pnpm run test:browser` (UI, voice, layout).
- `pnpm run test:container` (bundle website chạy trong Freenet iframe).

## Child DOX Index

Không có child doc.
