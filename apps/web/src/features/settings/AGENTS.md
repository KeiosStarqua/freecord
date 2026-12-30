# features/settings/ — Trang Community settings (`/settings`)

## Purpose

Trang cài đặt cộng đồng riêng ở route `/settings` (thay cho hộp thoại Community settings cũ), chỉ chủ phòng dùng: form chia bốn section **General**, **Discover listing**, **Access & limits**, **History preservation**; sidebar điều hướng section, top bar quay lại cộng đồng, save bar dính đáy với các trạng thái dirty/saving/error/saved. Reload giữ route `/settings`; người không phải chủ phòng bị đưa về cộng đồng. Entry point: nút **Community settings** (`data-act="settings"`, `SlidersHorizontal`) trên banner cộng đồng (góc trên phải, pill có nhãn) cho chủ phòng (prop `canSettings` của `SideView`) và mục **Community settings** trong menu Community.

## Ownership

- `SettingsSide.tsx`: nội dung `#side` — thẻ cộng đồng (avatar + tên + Community owner), danh sách section (`data-act="settings-section"`, `aria-current="location"`), nút **Back to community** (`data-act="settings-back"`). Export `SETTINGS_SECTIONS`.
- `SettingsTop.tsx`: nội dung `#top` — nút mobile, nút quay lại, tiêu đề "Community settings", `DebugToggle`.
- `SettingsMain.tsx`: form controlled trong `#settings-page` (scroll container): hero cộng đồng + badge Public/Private, bốn section, scroll-spy cập nhật section đang xem, validation inline, loading/error/saved, toggle công tắc native checkbox ẩn trên track tự vẽ, thống kê preserve (`last_check`: available/missing/corrupt/changed/repaired/failed) và cảnh báo `delegate:false`.
- `model.ts`: `PreserveStatus`, `CommunitySettingsForm`, `settingsFromSpace`, `parseTags`, `validateCommunitySettings`, `sameSettings` — helper thuần, không DOM/mạng.
- `index.ts`: export bề mặt feature (`SettingsSide`, `SettingsTop`, `SettingsMain`, helper/type).

## Local Contracts

- State/action qua controller: field `settings`, `settingsSection` (string), `settingsPreserveStatus`, `settingsPreserveLoading`; method `openSettings`, `closeSettings`, `setSettingsSection`, `loadSettingsPreserveStatus`, `saveCommunitySettings`; action `settings` (mở trang từ menu Community), `settings-back`/`settings-close`, `settings-section` với id `general|discover|access|history`.
- Route `/settings` khai báo ở `src/routes/settings.tsx` + `routeTree.gen.ts`; `App.tsx` parse route/routePath/go và render Settings components theo `c.settings`; controller giữ route khi `boot()` reload (`keepSettings`), xóa `settings` khi vào Home/Discover/room khác.
- Giữ `name=` cho form/e2e: `name`, `rules`, `openJoin`, `description`, `category`, `tags`, `language`, `listed`, `requests`, `size`, `preserve`; hook `#settings-page`, `#settings-save-state`, `data-act="settings-back"`, `data-act="settings-section"`.
- Submit client validate trước (`validateCommunitySettings` khớp `discoverMeta` phía controller: tên bắt buộc ≤48, mô tả ≤280 byte không control char, language `^[a-z]{2,8}$`, size 1000–64000) rồi gọi `saveCommunitySettings`: đổi preserve mới gọi `preserve-enable`/`preserve-disable`, dùng `manifest('Changed community settings', …)`, refresh rooms/Discover, reload `preserve-status`; lỗi lưu hiện ở `#settings-save-state[role=alert]`, không rời trang.
- Preserve status đọc bất đồng bộ qua `preserveStatus()` (`preserve-status`), toggle preserve bị khoá tới khi có kết quả; mở settings không đăng ký delegate/prompt Background. Toggle dùng `<input type="checkbox">` thật (overlay opacity-0) để keyboard/Playwright `check()/uncheck()` hoạt động.
- Không dùng localStorage cho state mới; mọi chuỗi người dùng render qua React text; icon dùng bộ nhúng hiện có (`@freecord/ui/freecord/icons`), không thêm dependency.
- Tailwind utility trên token; không thêm luật vào `ui.css`. Save bar sticky trong `#settings-page` (không phải modal); trên mobile thêm padding đáy tránh badge build.

## Work Guidance

- Đổi class Tailwind: chạy `pnpm --filter @freecord/web build:css` và commit `apps/web/src/tailwind.css`.
- Đổi validation/dirty: cập nhật `tests/settings.test.ts`; đổi route/hook form: cập nhật `tests/e2e/30-discover.spec.ts`.
- Không đổi wire format/contract ở đây; persistence vẫn qua `manifest`/transport như trước.

## Verification

- `node --test tests/settings.test.ts`
- `pnpm --filter @freecord/web exec tsc -p tsconfig.json --noEmit`
- `CHROMIUM=… node tests/e2e/30-discover.spec.ts`

## Child DOX Index

Không có child doc.
