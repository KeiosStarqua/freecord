# apps/web/ — Client UI và model

## Purpose

Chứa ứng dụng web loopback (`@freecord/web`): chiếu trạng thái từ snapshot contract, hiển thị, điều khiển chat/voice và vault mã hóa phía trình duyệt. `src/model.mjs` cũng được export qua `@freecord/web/model` cho transport, SDK, lab và test.

## Ownership

- `src/model.mjs`: `pack`/`unpack`, `defaults`, `validId`, `attachment`, `canPost`, `build` — chiếu snapshot thành state UI, dùng chung với `packages/transport/src/native.mjs` và `packages/sdk/src/integrations.mjs`.
- `src/main.mjs`: điều hướng, form, chat, upload, thông báo, tìm kiếm, gọi `globalThis.freecordClient` hoặc API `/api`.
- `src/view.mjs`: escape HTML, grammar markup giới hạn, avatar/thẻ, poll.
- `src/voice.mjs`: class `Voice` WebRTC mesh, signaling qua record contract, âm thanh/camera/chia sẻ màn hình.
- `src/vault.mjs`: `seal`/`restore` vault hồ sơ mã hóa PBKDF2 600.000 + AES-GCM, định dạng `v:3` tự chứa passphrase sinh sẵn để khôi phục không hỏi passphrase.
- `index.html`, `src/tokens.css`, `src/ui.css`, `src/icons.mjs`, `public/*.svg`, `public/install.webmanifest`: shell và tài nguyên tĩnh; `src/icons.mjs` là bộ Lucide nhúng sẵn. `src/tokens.css` là CSS sinh tự động từ `@freecord/design-tokens` (không sửa tay; sửa `packages/design-tokens/src/tokens.ts` rồi chạy `npm run build -w @freecord/design-tokens`). `index.html` nạp `/tokens.css` trước `/ui.css`; `ui.css` giữ luật `color-scheme` và layout. WASM artifact nằm ở `packages/contract-artifacts/dist/freecord.wasm`, không sửa tay.
- `package.json`: tên `@freecord/web`, export `./model`, script `dev` (qua `@freecord/dev-server`) và `test` (`tests/model.test.mjs`).

## Local Contracts

- `dialog` khoá nút submit và khôi phục nhãn gốc ở `finally`; lỗi hiện thành `.form-error` ngay trong hộp thoại (không chỉ toast) và nếu lỗi có `done` (tạo cộng đồng dở dang) nút đổi thành `Retry`. Khi tạo cộng đồng, `progress(done,total)` cập nhật thanh `.progress` (`n of total`, `Almost done…`) để người dùng thấy tiến độ trên peer thật; bấm Retry với cùng biểu mẫu sẽ tiếp tục phần còn lại.
- `unpack` phải fallback plain text thành `{k:'post',c:'general',text}`; mọi object hợp lệ có `k` dạng chuỗi.
- Chỉ nhận file an toàn qua `attachment`: data URL ảnh/audio/octet-stream (không SVG/JS/URL ngoài), độ dài < 710000; `resolveFile` ráp `part` tối đa 16 mảnh cùng khóa tác giả đầy đủ.
- Quyền: `canPost` xét owner, timeout, announcement, `c.write`; không dùng member ID ngắn cho quyết định bảo mật (DM trùng ID bị bỏ).
- UI tiếng Anh, không inline script, không tài nguyên ngoài (CSP của `tools/dev-server/server.mjs`); route tĩnh cố định `/[A-Za-z0-9_-]+\.(mjs|css|html|svg|webp|webmanifest)` ánh xạ `.mjs`/`.css` vào `src/` và `.svg`/`.webmanifest` vào `public/`.
- Liên kết mời local là `location.origin + '/?invitation=' + encodeURIComponent(code)`; trong website container (`location.pathname` khớp `/v1/contract/web/<key>/`) là `https://freenet.org/open#<key>/?invitation=...` để `/open` giữ link local-only. `readInviteUrl` đọc `?invitation=` (và `#invite=` cũ), chỉ xóa đúng tham số `invitation` khỏi URL (giữ `__sandbox=1`), kiểm tra `FC2.`/độ dài rồi mở hộp thoại Join điền sẵn mã.
- Mỗi lần `accept` phải sinh `seed`/khóa thành viên mới phía người nhận; mã mời chỉ chứa voucher chứ không chứa khóa riêng của thành viên (tránh lỗi chia sẻ danh tính kiểu River #1308).
- Trong website container (`native`), khóa riêng được mã hóa và lưu trong contract Freenet riêng; fragment `#vault=k.<token>` chỉ giữ khóa vault ngẫu nhiên nên reload tự khôi phục rooms, không hỏi passphrase lúc tạo/join/reload. Fragment cũ (JSON danh tính hoặc salt vault passphrase) vẫn được đọc; JSON cũ tự di chuyển sang contract vault. Khi vault danh tính được tạo tự động (tạo/tham gia/claim/khôi phục/di chuyển fragment cũ), backup được tạo tự động với passphrase ngẫu nhiên và hiện trong hộp thoại có thể tải hoặc sao chép cả passphrase lẫn nội dung backup; menu **Save encrypted identity file** tạo backup mới tương tự. Khôi phục chỉ cần chọn file backup, không hỏi passphrase. Link vault passphrase cũ chỉ báo cần khôi phục từ file backup, không mở hộp thoại hỏi passphrase.
- Mọi chỗ render nội dung người dùng phải qua `esc`/`rich` của `view.mjs`.
- Tuân thủ Apple HIG khi thêm/sửa màn hình; icon mới giữ Lucide cho tới khi có yêu cầu chuyển Phosphor.

## Work Guidance

- Sửa model/chiếu dữ liệu: chạy `tests/model.test.mjs` trước; không nhân bản logic giữa `src/model.mjs` và `packages/transport/src/native.mjs`.
- Sửa UI/voice: kiểm bằng `npm run test:browser`; sửa luồng website shell thì thêm `npm run test:container`.

## Verification

- `npm test` (model qua `@freecord/web` trong turbo).
- `npm run test:browser` (UI, voice, layout).
- `npm run test:container` (bundle website chạy trong Freenet iframe).

## Child DOX Index

Không có child doc.
