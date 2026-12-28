# packages/design-tokens/ — Design system tokens

## Purpose

Package TypeScript `@freecord/design-tokens` lưu toàn bộ design system hiện tại của Freecord (theme dark/light/ink, màu tĩnh, typography, spacing, radius, border, shadow, motion, breakpoint, z-index, opacity, iconography, layout và token component) và sinh CSS custom properties cùng theme Tailwind v4 cho `apps/web`.

## Ownership

- `src/tokens.ts`: nguồn sự thật duy nhất của design system; export `designTokens`, `themeColors`, `themeOverrides`, `colors`, `typography`, `spacing`, `radii`, `borders`, `shadows`, `motion`, `breakpoints`, `zIndex`, `opacity`, `iconography`, `layout`, `components` và các type liên quan.
- `src/css.ts`: `renderTokensCss()`/`tokensCss` sinh biến `--layout-*` (phẳng hóa từ `layout`) ở `:root`, các biến theme tương thích với `apps/web/src/ui.css` (`--bg`, `--side`, ..., `--bar`, `--size`) và override `data-theme`/`.dense`.
- `src/tailwind.ts`: `renderTailwindCss()`/`tailwindCss` sinh `@theme inline` (font, cỡ chữ, weight, leading, tracking, radius, shadow, breakpoint, ease/duration, container, màu semantic `--color-*` trỏ vào `var(--bg)`... và màu tĩnh avatar/overlay/brand), variant `theme-light`/`theme-ink`/`dense`, utility `z-*`, `opacity-*`, `duration-flash`, `focus-ring`; `flattenTokens()` phẳng hóa object token thành biến `--prefix-path`.
- `src/index.ts`: export public của package (`@freecord/design-tokens`).
- `scripts/build.ts`: ghi `tokens.css` và `tailwind.css` trong package (không còn bản copy trong `apps/web`); `--check` chỉ kiểm tra đồng bộ.
- `test/tokens.test.ts`: kiểm palette theme đầy đủ, override chỉ gồm khóa hợp lệ, CSS sinh ra khớp hai file đã commit và theme Tailwind phản ánh đúng token.
- `tokens.css` (export `@freecord/design-tokens/css`) và `tailwind.css` (export `@freecord/design-tokens/tailwind`): output sinh tự động, không sửa tay. `apps/web/src/routes/__root.tsx` import `@freecord/design-tokens/css?url`; `apps/web/styles/tailwind.css` `@import '@freecord/design-tokens/tailwind'`.

## Local Contracts

- Toàn bộ code trong package viết bằng TypeScript (`.ts`); Node chạy bằng `--experimental-strip-types` (không cần build JS).
- Mọi thay đổi design system sửa `src/tokens.ts` trước, chạy `pnpm --filter @freecord/design-tokens build`, rồi commit cả `tokens.css` và `tailwind.css`; chạy lại `pnpm --filter @freecord/web build:css` để cập nhật `apps/web/src/tailwind.css`.
- Không sửa trực tiếp `tokens.css`, `tailwind.css` hay các biến `--bg`/`--size` trong `apps/web/src/ui.css`; giữ tương thích tên biến hiện tại cho `apps/web/src/ui.css` và `apps/web/src/app/controller.mjs` (`data-theme`, `.dense`).
- `apps/web/src/routes/__root.tsx` nạp CSS theo thứ tự `tokens` → `tailwind` → `ui` qua link stylesheet (Vite `?url`); `apps/web/scripts/build-website.mjs` nội tuyến CSS từ container SPA build. `apps/web/styles/tailwind.css` không khai báo giá trị design nào; mọi giá trị mới thêm vào `src/tokens.ts`. Web khai báo `@freecord/design-tokens` là `workspace:*`; Turbo chạy `@freecord/design-tokens#build` trước `@freecord/web#build`.

## Work Guidance

- Token màu lấy đúng giá trị đang dùng trong UI; theme `light`/`ink` biểu diễn bằng override, màu resolve đầy đủ nằm ở `themeColors`.
- Spacing dùng thang px thực tế của UI; token component tham chiếu primitive (`spacing`, `radii`, `typography`) thay vì lặp chuỗi rời.

## Verification

- `pnpm --filter @freecord/design-tokens test` (gồm kiểm đồng bộ CSS sinh ra).
- `pnpm run build:web` để chắc website container nhận CSS token; `pnpm test` cho unit test chung.

## Child DOX Index

Không có child doc.
