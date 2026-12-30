# features/settings/ — Trang Community settings (`/settings/<section>`)

## Purpose

Trang cài đặt cộng đồng riêng ở bốn route `/settings/general`, `/settings/discover`, `/settings/access`, `/settings/history` (thay cho hộp thoại Community settings cũ), chỉ chủ phòng dùng: mỗi route hiển thị đúng một section **General**, **Discover listing**, **Access & limits**, **History preservation**; sidebar điều hướng route, top bar quay lại cộng đồng, save bar dính đáy với các trạng thái dirty/saving/error/saved. `/settings` (và section lạ) được chuyển về `/settings/general`; reload giữ đúng route/section; người không phải chủ phòng bị đưa về cộng đồng. Entry point: banner cộng đồng (`data-act="settings"`, pill nhãn **Community settings**) cho chủ phòng (prop `canSettings` của `SideView`); modal Community menu cũ đã bị xoá hẳn. Người không phải chủ phòng không thấy banner bấm được mà dùng lối tắt **Community rules** / **Events** / **Invite people** / **Leave community** (thêm **Moderation queue** nếu là deputy).

## Ownership

- `SettingsSide.tsx`: nội dung `#side` — thẻ cộng đồng (avatar + tên + Community owner), danh sách section (`data-act="settings-section"`, `aria-current="location"`, active theo `c.settingsSection`), nhóm **Manage** (mở các dialog `roles`, `stickers`, `requests`, `reports`, `moderation`, `audit`, `export`, `read-all`) và **Tools** (`contracts`, `directory`, `claim`, `game`), nút **Back to community** (`data-act="settings-back"`). Export `SETTINGS_SECTIONS`.
- `SettingsTop.tsx`: nội dung `#top` — nút mobile, nút quay lại, tiêu đề "Community settings", `DebugToggle`.
- `SettingsMain.tsx`: form controlled trong `#settings-page`: hero cộng đồng + badge Public/Private, chỉ render section theo route (`c.settingsSection`), validation inline (lỗi ở section khác thì mở route section đó rồi focus field), loading/error/saved, toggle công tắc native checkbox ẩn trên track tự vẽ, thống kê preserve (`last_check`: available/missing/corrupt/changed/repaired/failed) và cảnh báo `delegate:false`.
- `model.ts`: `PreserveStatus`, `CommunitySettingsForm`, `SETTINGS_SECTION_IDS`, `parseSettingsSection`, `settingsFromSpace`, `parseTags`, `validateCommunitySettings`, `sameSettings` — helper thuần, không DOM/mạng.
- `index.ts`: export bề mặt feature (`SettingsSide`, `SettingsTop`, `SettingsMain`, helper/type).

## Local Contracts

- State/action qua controller: field `settings`, `settingsSection` (section hiện tại theo route), `settingsPreserveStatus`, `settingsPreserveLoading`; method `openSettings(sync, section)`, `closeSettings`, `loadSettingsPreserveStatus`, `saveCommunitySettings`; action `settings` (mở trang từ banner cộng đồng), `settings-back`/`settings-close`, `settings-section` với id `general|discover|access|history` (mở route section tương ứng), cùng các action quản trị mở dialog trong nhóm Manage/Tools. Modal `manage`/`communityMenuForm` cũ đã xoá.
- Route `/settings` khai báo ở `src/routes/settings.tsx`, route con `/settings/$section` ở `src/routes/settings.$section.tsx` + `routeTree.gen.ts`; `src/app/route.ts` parse/routePath (dùng ở `App.tsx`/`controller.ts`, kèm `settingsSection`), `App.tsx` chuyển `/settings` về `/settings/general` và render Settings components theo `c.settings`; controller giữ route/section khi `boot()` reload (`keepSettings`), xóa `settings` khi vào Home/Discover/room khác.
- Giữ `name=` cho form/e2e: `name`, `rules`, `openJoin`, `description`, `category`, `tags`, `language`, `listed`, `requests`, `size`, `preserve`; hook `#settings-page`, `#settings-save-state`, `data-act="settings-back"`, `data-act="settings-section"`.
- Submit client validate trước (`validateCommunitySettings` khớp `discoverMeta` phía controller: tên bắt buộc ≤48, mô tả ≤280 byte không control char, language `^[a-z]{2,8}$`, size 1000–64000) rồi gọi `saveCommunitySettings`: đổi preserve mới gọi `preserve-enable`/`preserve-disable`, dùng `manifest('Changed community settings', …)`, refresh rooms/Discover, reload `preserve-status`; lỗi lưu hiện ở `#settings-save-state[role=alert]`, không rời trang.
- Preserve status đọc bất đồng bộ qua `preserveStatus()` (`preserve-status`), toggle preserve bị khoá tới khi có kết quả; mở settings không đăng ký delegate/prompt Background. Toggle dùng `<input type="checkbox">` thật (overlay opacity-0) để keyboard/Playwright `check()/uncheck()` hoạt động.
- Không dùng localStorage cho state mới; mọi chuỗi người dùng render qua React text; icon dùng bộ nhúng hiện có (`@freecord/ui/freecord/icons`), không thêm dependency.
- Tailwind utility trên token; không thêm luật vào `ui.css`. Save bar sticky trong `#settings-page` (không phải modal); trên mobile thêm padding đáy.

## Work Guidance

- Đổi class Tailwind: chạy `pnpm --filter @freecord/web build:css` và commit `apps/web/src/tailwind.css`.
- Đổi validation/dirty: cập nhật `tests/settings.test.ts`; đổi route/hook form: cập nhật `tests/e2e/30-discover.spec.ts` (navigate qua `data-act="settings-section"` và kiểm `/settings/<section>`).
- Không đổi wire format/contract ở đây; persistence vẫn qua `manifest`/transport như trước.

## Verification

- `node --test tests/settings.test.ts`
- `pnpm --filter @freecord/web exec tsc -p tsconfig.json --noEmit`
- `CHROMIUM=… node tests/e2e/30-discover.spec.ts`

## Child DOX Index

Không có child doc.
