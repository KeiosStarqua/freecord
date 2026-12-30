# tests/ — Kiểm thử

## Purpose

- `tests/media/`: FreeMedia v1 (`protocol.test.ts`, `media.test.ts`, `peer-smoke.ts`, `peer-native.ts`, `benchmark.ts`); chạy `pnpm run test:media` / `pnpm run test:media:peer` / `pnpm run bench:media`.

Bộ kiểm thử tự tạo thư mục tạm, peer cục bộ cô lập và Chromium headless cho các tầng model, contract, HTTP, mạng, UI và website container.

## Ownership

- `model.test.ts`: unit test `node:test` cho `apps/web/src/model.ts` (layout owner key, vote, attachment parts, canPost, DM giả public, xác minh link `member.uid` của thành viên phòng).
- `native-create.test.ts`: unit test `node:test` cho `Native.create` với transport giả (giới hạn song song, retry timeout, resume, đổi biểu mẫu).
- `vault.test.ts`: unit test `node:test` cho BIP-39 24 từ, dẫn xuất khóa nhất quán giữa thiết bị, backup v4 Argon2id/AES-GCM không lộ khóa, sai phrase/ciphertext bị sửa phải fail, và migrate v3→v4 giữ nguyên public key.
- `format.test.ts`: unit test `node:test` cho `apps/web/src/format.ts` (`formatFileSize` B/KiB/MiB, giá trị thiếu/âm).
- `debug.test.ts`: unit test `node:test` cho `apps/web/src/debug.ts` (`buildDebugInfo`): phân loại community/channel contracts, mode legacy/v3 + journal segments, message groups theo source/slot/contract ID + policy version/rows, dedupe topic và snapshot rỗng.
- `contracts-registry.test.ts`: unit test `node:test` cho `packages/contract-artifacts/contracts.json` schema v2 — `current` khớp blake3 wasm, `protocol`/`minProtocol`/`schema` là số nguyên, `legacy` hợp lệ (có thể rỗng), `publisher`/`pointer` null hoặc hợp lệ và chữ ký pointer khớp khóa publisher; `discover.hash` khớp blake3 `freecord-discover.wasm`.
- `discover.test.ts`: unit test `node:test` cho wire helpers Discover (`packages/transport/src/discover.ts`): ký/verify, từ chối sửa nội dung/chữ ký, giới hạn trường và lọc tombstone.
- `discover.ts`: peer cục bộ cho Public community + thư mục Discover (`discover-list`, `join-public`, cập nhật metadata, tắt Public xoay epoch/mã mời cũ vô hiệu, publish lại, nhiều cộng đồng).
- `release.ts`: release registry contract trên peer cục bộ (khóa publisher tạm): bản ghi ký bằng JS được WASM chấp nhận, `issued` mới nhất thắng và bản cũ không rollback, bản giả bị từ chối, client cũ với pointer bundle lỗi thời thấy `upgrade-available` qua contract. Unit `adopt`/`release.hash` nằm trong `transport-resolver.test.ts`.
- `contract.ts`: ACL/chữ ký/mã hóa/apply/receipt qua peer cục bộ và `Client`.
- `pagination.test.ts`: unit test helper phân trang v3 (`pageSlot`/`parsePageSlot`, u64 canonical/BigInt, record head, merge hint max tất định, journal slot/head). `pagination.ts`: peer cục bộ kiểm legacy + trang v3 xác định, rollover, reaction/edit xuyên trang và fallback khi head hint bị đầu độc.
- `journal.test.ts`: unit test chữ ký operation v3 (domain `op` gắn kênh, không gắn trang; row legacy vẫn dùng domain `entry`). `journal.ts`: peer cục bộ kiểm tạo channel mới provision sẵn journal segment/head để tin đầu tiên không tạo contract, member tự tạo page khi owner offline (nhiều trang), journal envelope/row cap, delivery states `available`, retry idempotent không trùng tin/row, fallback journal-only, chống head hint giả, history lazy có giới hạn, tin 62.000 byte, retention manifest/verify/repair trên peer.
- `retention.test.ts`: unit test `packages/transport/src/retention.ts` (checksum blake3, phát hiện thiếu, repair chỉ khi contract thiếu, không ghi đè state mới hơn, replication cần nhiều provider cùng checksum).
- `preserve.test.ts`: unit test preserve-history transport (`preserve-enable` chọn kênh/all channels + manifest `_retention`, `_preserve` load/save, union contract id qua nhiều phòng và `clear` khi disable, `preserve-refresh` verify/repair/skipped_changed/last_check, delegate thiếu/lỗi best-effort, validate kênh, dispatch và protocol `get/set/clear` của `PreserveDelegate` với transport giả).
- `integration.ts`: HTTP server/token/origin, bot, webhook, peer local; CLI qua `apps/cli/src/index.mjs`; danh tính toàn cục giữa hai client ở hai cộng đồng khác nhau (kết bạn, nhắn tin toàn cục, dấu đã đọc DM qua `g-mark-read`/`g-snapshot.read`, chặn, link `member.uid` hợp lệ).
- `network.ts`: hai peer `freenet local` cô lập nối nhau qua loopback, kiểm tạo phòng/mời/tin.
- `browser.ts`: Playwright + Chromium + peer cục bộ + STUN loopback cho luồng UI, file, voice.
- `e2e/`: E2E UI theo tính năng (00-smoke chặn `/api` có chủ đích để kiểm `data-loading` trên nút gửi và submit hộp thoại; 10-dm Home/Friends/DM; 15-composer-menu kiểm nút `+` composer mở menu neo phía trên với đủ mục, đóng bằng Escape, mở bằng bàn phím và chọn Create poll mở hộp thoại; 20-attachment kiểm hàng review tệp hiện tên + dung lượng, thumbnail ảnh và nút `Remove attachment`, rồi gửi kèm tin, ảnh full-res và lightbox rộng có nút tải; 30-discover bật Public trong Community settings, fresh identity mở Discover, lọc/tìm, Join ngay, rồi tắt Public ẩn khỏi Discover; 40-mentions gõ `@` gợi ý thành viên kèm vai trò, chọn bằng `Enter`, gửi và thấy mention được tô; 45-profile kiểm roster, quyền admin-only, sửa profile và đồng bộ giữa thành viên; 50-moderation kiểm report, hide bài, word filter và timeout; 60-channels kiểm popup Create Channel/Edit Channel, nút submit khóa theo tên, chèn emoji, tạo text/voice/forum, Private Channel theo role và ẩn kênh khỏi role khác; 70-debug kiểm Preferences → Debug details hiện đủ contract ID + policy version của topic đã tải, kênh không active gập sẵn và mở ra đủ key, lưu Debug mở `#debug-drawer` live trên giao diện chính, panel vẫn mở trên Home/Discover với trạng thái `No community loaded` + hướng dẫn, nút Bug có ở top bar Home/Discover, Escape đóng ở Home, đóng/mở lại từ nút Bug trên top bar, preference được lưu sau khi mở lại Preferences và reload trang; 55-jump-latest kiểm cuộn lên khỏi cuối hiện pill `Jump to latest`, tin mới khi đang đọc tin cũ không kéo vị trí mà hiện "1 new message", bấm pill cuộn về cuối, xóa chưa đọc và tự follow tin sau; 56-loading-state kiểm chuyển cộng đồng chưa cache hiện loading card giữa chat, skeleton sidebar/top/members và composer khoá `Loading messages…`, rồi mở khoá khi snapshot về; 10-dm kiểm thêm hội thoại Home DM). `40-helpers.ts` chứa helper modal `[role=dialog]`, chat, roster và poll dùng chung cho các spec people/moderation. `harness.ts` (`spec(name, fn)`: peer cô lập + lab seed Orbit Studio + STUN loopback + Chromium; `lab.open(i)` trang cho profile seed i, `lab.fresh()` profile trống, `lab.step()`, helper `click/channel/submit/send`, lỗi `pageerror` làm spec fail), `run.ts` (chạy tuần tự mọi `*.spec.ts`, mỗi file một process/cổng riêng, lọc theo đối số), và các `NN-<domain>.spec.ts`. Chạy `pnpm run test:e2e [filter]`. `browser.ts` cũ giữ nguyên.
- `container.ts`: kiểm `apps/web/dist-website/index.html` đã publish trên Freenet website bằng Chromium hai trang, gồm tạo danh tính trước khi có cộng đồng (mở Home với `#dm-search`, thẻ Find community/Join/Create rồi mới tạo cộng đồng), URL cha chỉ cập nhật hash route không lộ token vault (`#/dm`, `#/settings/general`) và reload URL route đó vẫn khôi phục đúng danh tính + trang, vault danh tính trong contract tự mở lại sau reload nhờ delegate (URL không có `#vault=`), mở link `#vault=k.<token>` khôi phục đúng danh tính owner rồi xoá token khỏi URL, backup tự động BIP-39 24 từ + file v4 không chứa phrase/pass, khôi phục từ file v4 + phrase, khôi phục chỉ bằng recovery phrase, di chuyển fragment danh tính cũ sang contract vault và xoá `#vault=` khỏi URL, và khôi phục vault ở trang URL trống.

## Local Contracts

- Không bao giờ chạy test trên hồ sơ người dùng thật; mọi test dùng `mkdtempSync` và dọn dẹp.
- Port mặc định chỉnh qua `TEST_PEER_PORT`, `LAB_PORT`, `LAB_PEER_PORT`, `WEBSITE_PORT` khi bận; `CHROMIUM` trỏ trình duyệt tương thích.
- Test phải chịu được delivery bất đồng bộ qua peer loopback (poll có giới hạn thời gian, không sleep cố định dài).
- Mọi stub/peer mạng bind loopback; đóng process/browser/server trong `finally` để không để lại tiến trình mồ côi.
- Mọi file kiểm thử viết bằng TypeScript (`.ts`), chạy trực tiếp bằng Node type stripping; không dùng `.mjs` cho test.
- Unit test được chạy qua script `test` của package tương ứng (`@freecord/web`, `@freecord/transport`) dưới Turborepo; các file test ở root `tests/` không phải workspace package.

## Work Guidance

- Bug logic/wire format/ACL: thêm test fail trước ở `model.test.ts` hoặc `contract.ts`, rồi sửa tối thiểu.
- Không sửa test thành "pass giả" khi thiếu binary/Playwright; báo rõ chưa kiểm.

## Verification

- `pnpm test`, `pnpm run test:contracts`, `pnpm run test:discover`, `pnpm run test:integration`, `pnpm run test:network`, `pnpm run test:browser`, `pnpm run test:e2e`, `pnpm run test:container` (hoặc `pnpm run verify`).

## Child DOX Index

Không có child doc.
