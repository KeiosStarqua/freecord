# packages/design-tokens/ — Design system tokens

## Purpose

Package TypeScript `@freecord/design-tokens` lưu toàn bộ design system hiện tại của Freecord (theme dark/light/ink, màu tĩnh, typography, spacing, radius, border, shadow, motion, breakpoint, z-index, opacity, iconography, layout và token component) và sinh CSS custom properties cho `apps/web`.

## Ownership

- `src/tokens.ts`: nguồn sự thật duy nhất của design system; export `designTokens`, `themeColors`, `themeOverrides`, `colors`, `typography`, `spacing`, `radii`, `borders`, `shadows`, `motion`, `breakpoints`, `zIndex`, `opacity`, `iconography`, `layout`, `components` và các type liên quan.
- `src/css.ts`: `renderTokensCss()`/`tokensCss` sinh các biến theme tương thích với `apps/web/src/ui.css` (`--bg`, `--side`, ..., `--bar`, `--size`) và override `data-theme`/`.dense`.
- `src/index.ts`: export public của package (`@freecord/design-tokens`).
- `scripts/build.ts`: ghi `tokens.css` và bản copy `apps/web/src/tokens.css`; `--check` chỉ kiểm tra đồng bộ.
- `test/tokens.test.ts`: kiểm palette theme đầy đủ, override chỉ gồm khóa hợp lệ, CSS sinh ra khớp hai file đã commit.
- `tokens.css`: output sinh tự động, export qua `@freecord/design-tokens/css`; không sửa tay. `apps/web/src/tokens.css` là bản copy được `apps/web/src/routes/__root.tsx` import qua Vite `?url`.

## Local Contracts

- Toàn bộ code trong package viết bằng TypeScript (`.ts`); Node chạy bằng `--experimental-strip-types` (không cần build JS).
- Mọi thay đổi design system sửa `src/tokens.ts` trước, chạy `pnpm --filter @freecord/design-tokens build`, rồi commit cả `tokens.css` và `apps/web/src/tokens.css`.
- Không sửa trực tiếp `tokens.css`, `apps/web/src/tokens.css` hay các biến `--bg`/`--size` trong `apps/web/src/ui.css`; giữ tương thích tên biến hiện tại cho `apps/web/src/ui.css` và `apps/web/src/app/controller.mjs` (`data-theme`, `.dense`).
- `apps/web/src/routes/__root.tsx` nạp CSS theo thứ tự `tokens` → `tailwind` → `ui` qua link stylesheet (Vite `?url`); `apps/web/scripts/build-website.mjs` nội tuyến CSS từ container SPA build. Tailwind map token trong `apps/web/styles/tailwind.css`, không khai báo lại giá trị màu trong đó.

## Work Guidance

- Token màu lấy đúng giá trị đang dùng trong UI; theme `light`/`ink` biểu diễn bằng override, màu resolve đầy đủ nằm ở `themeColors`.
- Spacing dùng thang px thực tế của UI; token component tham chiếu primitive (`spacing`, `radii`, `typography`) thay vì lặp chuỗi rời.

## Verification

- `pnpm --filter @freecord/design-tokens test` (gồm kiểm đồng bộ CSS sinh ra).
- `pnpm run build:web` để chắc website container nhận CSS token; `pnpm test` cho unit test chung.

## Child DOX Index

Không có child doc.
