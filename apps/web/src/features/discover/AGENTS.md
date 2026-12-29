# features/discover/ — Trang Discover (thư mục cộng đồng Public)

## Purpose

Trang Discover giống Discord ở `/discover`: đọc contract thư mục chung `freecord-discover` qua controller (`discover-list`), trình bày tab danh mục, tìm kiếm, hero và lưới thẻ cộng đồng Public (Join/Open) kèm các trạng thái loading/empty/error/no-match. Entry points: nút la bàn trên rail (`RailView`, `data-act="discover"`, className `server discover`, `chosen` khi đang ở Discover) và mục Discover trong Home sidebar (`HomeSide`, `data-act="discover"`).

## Ownership

- `DiscoverSide.tsx`: nội dung `#side` — brand line "Discover" + nút Preferences, dòng "Servers" active (không action) + "Friends & DMs" (`data-act="home"`), mục **Your communities** (chỉ community `rooms[].owner`; mỗi dòng `data-owner`, avatar, tên, badge Public/Private theo `discoverEntries`, nút `data-act="discover-publish"` id=owner nhãn Make public / Edit listing / Manage listing), thẻ help "Join a public community" + nút Create a community (`data-act="new"`).
- `DiscoverTop.tsx`: nội dung `#top` — nút mobile, tiêu đề Discover, ô tìm `#discover-search` (đọc/ghi `c.discoverQuery`/`setDiscoverQuery`), nút refresh (`data-act="discover-refresh"`).
- `DiscoverMain.tsx`: nội dung `#chat` — `#discover-page` tự scroll; tab danh mục (`discover-category`, `role="tab"`/`aria-selected`), hero gradient, heading "Featured communities" + đếm, thẻ cộng đồng và 4 trạng thái rỗng/lỗi/không khớp + footer note. Avatar thẻ là `CommunityAvatar` (DiceBear `shapes`, seed = `entry.owner`). Thẻ: `Open community` (`room`, `id=owner`) khi đã tham gia, `Join community` (`discover-join`, `id=owner`) với `data-loading` merge `c.discoverJoining[owner]`.
- `PublishForm.tsx`: `discoverPublishForm` (avatar + tên + trạng thái, mô tả, danh mục, tag, language, nút `ActionButton` `discover-hide` khi đang Public) và `hideDiscoverForm` (cảnh báo ẩn + mã mời công khai cũ hết hiệu lực).
- `model.ts`: `DISCOVER_CATEGORIES`/`DISCOVER_CATEGORY_LABELS` (giữ đồng bộ contract), `sanitizeDiscoverEntry` (không ném lỗi), `categoryLabel`, `selectDiscoverEntries` (filter category + query, sort members desc rồi name).
- `index.ts`: export bề mặt feature (`DiscoverSide`/`DiscoverTop`/`DiscoverMain` cho `App.tsx` của controller).

## Local Contracts

- Chỉ đọc state/action qua controller: `discover`, `discoverEntries`, `discoverLoading`, `discoverLoaded`, `discoverError`, `discoverCategory`, `discoverQuery`, `discoverJoining`, `isJoined(owner)`, `rooms` (cờ `owner`), `setDiscoverCategory`, `setDiscoverQuery`; action `discover`, `discover-category` (`id`=`home|gaming|music|entertainment|tech|education|student|art|social|sports|other`), `discover-refresh`, `discover-clear`, `discover-join` (`id`=owner), `discover-publish` (`id`=owner), `discover-hide` (`id`=owner), `room` (`id`=owner). Không đọc `room`/`m` cho dữ liệu Discover.
- Mọi chuỗi người dùng là không tin cậy: render qua React text (không `dangerouslySetInnerHTML` ngoài SVG DiceBear trong `CommunityAvatar`), cắt chuỗi hiển thị trong `model.ts`, `key={entry.owner}`, không render `invite`/`sig`. Publish/hide là owner-only ở transport (`discover-info`/`discover-set` kiểm `pub(seed) === owner`, validate metadata bằng `discoverBody` trước khi lưu layout).
- Hook e2e: `#discover-page`, `#discover-search`, `data-act` `discover` (rail + HomeSide), `discover-category`, `discover-refresh`, `discover-clear`, `discover-join`, `discover-publish`, `discover-hide`, `room`, `home`, `new`, và `#side [aria-label="Your communities"] [data-owner]`. Giữ hook `#side [data-act=directory]`, `#side [data-act=new]`, `#side [data-act=join]`, `#rail [data-act=home]`.
- Tailwind utility trên token (`bg-surface`/`bg-tint`/`bg-purple`/`border-border`/`text-sub`/`text-body`/`text-text`, `rounded-*`, breakpoint `compact:`=1100px/`wide:`=1550px); không thêm luật vào `ui.css`, không icon/dependency mới.

## Work Guidance

- Đổi class Tailwind: chạy `pnpm --filter @freecord/web build:css` và commit `apps/web/src/tailwind.css`.
- Danh sách danh mục phải khớp `DISCOVER_CATEGORIES` của contract (`contracts/discover`); sửa cả hai nếu thay đổi.

## Verification

- `apps/web/node_modules/.bin/tsc -p apps/web/tsconfig.json --noEmit`.
- `pnpm --filter @freecord/web build:css` (kiểm class Tailwind sinh đủ).

## Child DOX Index

Không có child doc.
