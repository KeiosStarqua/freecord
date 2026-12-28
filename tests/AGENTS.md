# tests/ — Kiểm thử

## Purpose

Bộ kiểm thử tự tạo thư mục tạm, peer cục bộ cô lập và Chromium headless cho các tầng model, contract, HTTP, mạng, UI và website container.

## Ownership

- `model.test.mjs`: unit test `node:test` cho `apps/web/src/model.mjs` (layout owner key, vote, attachment parts, canPost, DM giả public).
- `native-create.test.mjs`: unit test `node:test` cho `Native.create` với transport giả (giới hạn song song, retry timeout, resume, đổi biểu mẫu).
- `contract.mjs`: ACL/chữ ký/mã hóa/apply/receipt qua peer cục bộ và `Client`.
- `integration.mjs`: HTTP server/token/origin, bot, webhook, peer local; CLI qua `apps/cli/src/index.mjs`.
- `network.mjs`: hai peer `freenet local` cô lập nối nhau qua loopback, kiểm tạo phòng/mời/tin.
- `browser.mjs`: Playwright + Chromium + peer cục bộ + STUN loopback cho luồng UI, file, voice.
- `container.mjs`: kiểm `apps/website/index.html` đã publish trên Freenet website bằng Chromium hai trang, gồm vault danh tính trong contract tự mở lại sau reload không cần passphrase (`#vault=k.<token>`), backup tự động sau khi tạo/tham gia có passphrase sinh sẵn và nội dung mã hóa sao chép được, khôi phục file backup không hỏi passphrase, di chuyển fragment danh tính cũ sang contract vault, và khôi phục vault mã hóa ở trang mới.

## Local Contracts

- Không bao giờ chạy test trên hồ sơ người dùng thật; mọi test dùng `mkdtempSync` và dọn dẹp.
- Port mặc định chỉnh qua `TEST_PEER_PORT`, `LAB_PORT`, `LAB_PEER_PORT`, `WEBSITE_PORT` khi bận; `CHROMIUM` trỏ trình duyệt tương thích.
- Test phải chịu được delivery bất đồng bộ qua peer loopback (poll có giới hạn thời gian, không sleep cố định dài).
- Mọi stub/peer mạng bind loopback; đóng process/browser/server trong `finally` để không để lại tiến trình mồ côi.
- Unit test được chạy qua script `test` của package tương ứng (`@freecord/web`, `@freecord/transport`) dưới Turborepo; các file test ở root `tests/` không phải workspace package.

## Work Guidance

- Bug logic/wire format/ACL: thêm test fail trước ở `model.test.mjs` hoặc `contract.mjs`, rồi sửa tối thiểu.
- Không sửa test thành "pass giả" khi thiếu binary/Playwright; báo rõ chưa kiểm.

## Verification

- `npm test`, `npm run test:contracts`, `npm run test:integration`, `npm run test:network`, `npm run test:browser`, `npm run test:container` (hoặc `npm run verify`).

## Child DOX Index

Không có child doc.
