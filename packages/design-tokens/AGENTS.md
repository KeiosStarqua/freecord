# packages/design-tokens/ — Design tokens (DTCG) and code generation

## Purpose

Package TypeScript `@freecord/design-tokens` giữ nguồn sự thật design system Freecord dưới dạng JSON DTCG trong `tokens/`, validate/compile token graph (alias, kiểu dữ liệu, theme shape) rồi sinh code cho web (`src/tokens.ts`, `tokens.css`, `tailwind.css`) và native Rust (`crates/freecord-design-tokens/src/generated.rs`). Theme gồm `dark` (mặc định), `light`, `ink`.

## Ownership

- `tokens/config.json`: metadata theme (`defaultTheme`, `themeNames`, `themeColorSchemes`).
- `tokens/`: nguồn sự thật duy nhất gồm `semantic.json` (export `colors`), `typography.json`, `primitives.json` (`spacing`, `radii`, `borders`, `shadows`, `motion`, `breakpoints`, `zIndex`, `opacity`, `iconography`), `layout.json`, `components.json`, `themes/dark.json`, `themes/light.json`, `themes/ink.json`.
- Định dạng token: `{ "$type": "...", "$value": ... }` (cho phép `$description`/`$extensions`); type DTCG chuẩn dùng ở đây: `color`, `dimension`, `duration`, `fontFamily`, `fontWeight`, `number`; custom type của Freecord cho giá trị CSS/array không có trong DTCG: `css`, `colorList`, `numberList`, `stringList`. Color viết dạng `{ colorSpace: "srgb", components: [r,g,b] (0..1), alpha, hex }`; dimension/duration dạng `{ value, unit }`. Alias DTCG `{group.token}` chỉ nhận toàn bộ `$value`, compiler resolve đệ quy và báo lỗi nếu thiếu target, vòng lặp hoặc sai kiểu.
- `src/dtcg.ts`: parse/merge file, validate `$type`/`$value`/alias/theme shape, `compileTokenFiles`, chuyển token sang giá trị JS (`tokenToJs`, `groupToJs`).
- `src/ts.ts`: `designTokensFromCompiled` (dựng object giống `designTokens`) và `renderTokensTs` (sinh `src/tokens.ts`); `EXPORT_GROUP_ORDER` quyết định thứ tự export/group.
- `src/css.ts`: `renderTokensCss(tokens?)` sinh biến layout + theme CSS + override theme/dense.
- `src/tailwind.ts`: `renderTailwindCss(tokens?)`, `flattenTokens`, `kebab` sinh `@theme inline`, variant `theme-*`/`dense`, utility `z-*`/`opacity-*`/`focus-ring`.
- `src/rust.ts`: `renderRust(compiled)` sinh crate Rust dependency-free; module snake_case, const SCREAMING_SNAKE_CASE (key số bắt đầu bằng `_`, ví dụ `spacing::_12`), color `Color::from_hex(0xRRGGBBAA)`, dimension px/duration giây là `f32`, CSS/string là `&'static str`, ngoài ra sinh `DARK_THEME`/`LIGHT_THEME`/`INK_THEME`, `DEFAULT_THEME_NAME`, `DEFAULT_THEME`, `get_theme`.
- `src/tokens.ts`, `tokens.css`, `tailwind.css`, `crates/freecord-design-tokens/src/generated.rs`: output sinh tự động, không sửa tay.
- `src/index.ts`: export public package TS (`@freecord/design-tokens`).
- `scripts/build.ts`: đọc `tokens/*.json`, `tokens/themes/*.json`, `tokens/config.json`, compile rồi ghi 4 output; `--check` fail nếu bất kỳ output nào lệch.
- `test/tokens.test.ts`: kiểm theme/CSS/Tailwind, compile DTCG (alias, cycle, trùng token, sai màu, thiếu theme shape) và so khớp `tokens.ts`/`generated.rs` đã commit với kết quả sinh lại.

## Local Contracts

- Mọi thay đổi design system sửa JSON trong `tokens/` trước, chạy `pnpm --filter @freecord/design-tokens build`, rồi commit cả 4 output (`src/tokens.ts`, `tokens.css`, `tailwind.css`, `crates/freecord-design-tokens/src/generated.rs`). Nếu CSS/Tailwind web thay đổi, chạy thêm `pnpm --filter @freecord/web build:css` và commit `apps/web/src/tailwind.css` nếu đổi.
- Không sửa trực tiếp `src/tokens.ts`, `tokens.css`, `tailwind.css`, `generated.rs`; không khai báo giá trị design mới trong `apps/web/styles/tailwind.css` hay `apps/web/src/ui.css`. Giữ tên biến CSS cũ `--bg`, `--side`, ..., `--size`, `--bar` cho `apps/web/src/ui.css` và `apps/web/src/app/controller.ts` (`data-theme`, `.dense`).
- Theme files phải có cùng tập key theo cùng thứ tự và chỉ chứa token `color`; `themeOverrides` được sinh bằng cách diff với `defaultTheme`. `config.json` phải khớp danh sách file theme.
- Ưu tiên kiểu DTCG chuẩn khi giá trị phù hợp; chỉ dùng custom type (`css`, `colorList`, `numberList`, `stringList`) cho biểu thức CSS/array không có kiểu DTCG tương đương. Không thêm type lạ nếu chưa cập nhật `dtcg.ts`, `ts.ts`, `rust.ts` và test.
- Web nạp CSS theo thứ tự `tokens` → `tailwind` → `ui` (`routes/__root.tsx` dùng `@freecord/design-tokens/css?url`; `apps/web/styles/tailwind.css` import `@freecord/design-tokens/tailwind`); `apps/web/scripts/build-website.ts` nội tuyến CSS từ container build. Turbo task `@freecord/design-tokens#build` khai báo cả 4 output.
- Rust crate sinh ra phải dependency-free (không kéo `rune` hay crates khác), build được không cần Node vì `generated.rs` đã commit; `crates/freecord-design-tokens/src/types.rs` là phần viết tay (Color/ThemeMode/ThemeColors).

## Work Guidance

- Thêm/sửa token: sửa JSON trong `tokens/`, không sửa output; alias phải trỏ tới token khác cùng file hoặc file khác sau khi merge root.
- Thêm group export mới ở TypeScript: cập nhật `EXPORT_GROUP_ORDER` trong `src/ts.ts` và thêm file JSON tương ứng; Rust sinh module theo cùng danh sách.
- Alias giữ nguyên giá trị lúc compile (TS/CSS sinh giá trị đã resolve; component web vẫn dùng chuỗi `var(--x)` dưới custom type `css` cho theme động).
- Giữ output deterministic (thứ tự file sort theo tên, serializer ổn định); đổi generator phải regenerate toàn bộ output.

## Verification

- `pnpm --filter @freecord/design-tokens test` (gồm đồng bộ `tokens.ts`/`generated.rs` và test compiler DTCG).
- `pnpm --filter @freecord/design-tokens build:check` (fail nếu output lệch JSON).
- `pnpm --filter @freecord/web build:css` khi thay đổi CSS/Tailwind web.
- `cargo test -p freecord-design-tokens` qua pueue group `rust` (submit, wait, đọc log) khi đụng crate Rust.

## Child DOX Index

Không có child doc.
