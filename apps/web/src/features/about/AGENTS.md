# features/about/ — Trang About Freecord (`/about`)

## Purpose

Trang thông tin ứng dụng ở route `/about` (mở trực tiếp bằng `#vault=...&r=/about`, nút Info trên rail hoặc nút **About Freecord** trong Preferences): hiển thị build number hiện tại kèm nút Copy, mô tả ngắn và chi tiết peer/cộng đồng đang tải. Thay cho badge build cố định ở góc dưới phải.

## Ownership

- `AboutSide.tsx`: nội dung `#side` — brandline "About" + nút App preferences, thẻ Freecord, nút quay lại (`data-act="about-back"`, nhãn Back to community hoặc Back to Home theo `c.m`).
- `AboutTop.tsx`: nội dung `#top` — nút mobile, nút quay lại, tiêu đề "About Freecord", `DebugToggle`.
- `AboutMain.tsx`: nội dung `#chat` (`#about-page` tự scroll) — header Freecord, section **Build** với `#about-build` (`__FREECORD_VERSION__`) và nút `#about-copy-build` (Copy build → Copied 1.5s), section **Connection** khi `c.m` có (mode/privacy, community owner key, verifying key, storage, last sync, warning, nút Refresh peer `reload`).
- `index.ts`: export bề mặt feature (`AboutSide`, `AboutTop`, `AboutMain`).

## Local Contracts

- Build lấy từ `__FREECORD_VERSION__` do `vite.config.ts` tiêm (`<git short hash> <UTC build time>`); nút Copy gọi `controller.copy(value)` (trả `true` khi clipboard thành công, `false` khi mở dialog copy tay).
- Route `/about` khai báo ở `src/routes/about.tsx` + `routeTree.gen.ts`; `src/app/route.ts` parse/routePath (dùng ở `App.tsx`/`controller.ts`) và `App.tsx` render About theo `c.about`; controller giữ field `about`, method `openAbout`/`closeAbout`, action `about-page`/`about-back`; `boot()` giữ route khi reload (`keepAbout`) và trang chạy được cả khi chưa có cộng đồng (back về Home) hoặc đã có cộng đồng (back về community).
- Hook: `#about-page`, `#about-build`, `#about-copy-build`, `data-act="about-back"`, `data-act="about-page"` (rail + Preferences).
- Không còn badge nổi ở góc màn hình; không thêm luật vào `ui.css`, icon dùng bộ nhúng hiện có.

## Work Guidance

- Đổi class Tailwind: `pnpm --filter @freecord/web build:css` và commit `apps/web/src/tailwind.css`.
- Đổi format build ở `apps/web/vite.config.ts` phải giữ hiển thị/copy nguyên chuỗi trên trang About.

## Verification

- `pnpm --filter @freecord/web test`
- `pnpm run build:web`, sau đó mở website với `#vault=...&r=/about` và kiểm tra build + Copy.

## Child DOX Index

Không có child doc.
