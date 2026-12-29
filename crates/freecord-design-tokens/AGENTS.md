# crates/freecord-design-tokens/ — Rust design tokens crate

## Purpose

Crate Rust dependency-free `freecord-design-tokens`, sinh tự động từ DTCG JSON của `packages/design-tokens/tokens/` để client native (Rune desktop) dùng chung design system với web mà không parse JSON lúc runtime.

## Ownership

- `Cargo.toml`: crate `freecord-design-tokens` version 0.2.0, edition 2024, `publish = false`, không dependency.
- `src/generated.rs`: file sinh tự động bởi `pnpm --filter @freecord/design-tokens build` (không sửa tay). Export các module `colors`, `typography`, `spacing`, `radii`, `borders`, `shadows`, `motion`, `breakpoints`, `z_index`, `opacity`, `iconography`, `layout`, `components` cùng `DARK_THEME`, `LIGHT_THEME`, `INK_THEME`, `DEFAULT_THEME_NAME`, `DEFAULT_THEME`, `get_theme`.
- `src/types.rs`: phần viết tay — `Color` (kênh 8-bit, `from_hex(0xRRGGBBAA)`, `hex() -> 0xRRGGBBAA`, `rgb_hex() -> 0xRRGGBB`, `rgb()`), `ThemeMode { Dark, Light, Ink }` (Default = Dark), `ThemeColors` (14 màu semantic), `Theme = ThemeColors`.
- `src/lib.rs`: khai báo module và re-export public (`Color`, `Theme`, `ThemeColors`, `ThemeMode`, toàn bộ generated).
- `src/tests.rs`: unit test roundtrip màu, theme đầy đủ/khác nhau, giá trị scale/typography/avatar palette.

## Local Contracts

- Không sửa `src/generated.rs` bằng tay; sửa token trong `packages/design-tokens/tokens/` rồi chạy `pnpm --filter @freecord/design-tokens build`.
- Crate không thêm dependency (kể cả `rune`); adapter chuyển `Color` sang kiểu framework nằm ở app dùng crate. Client Rune desktop thêm đường dẫn: `freecord-design-tokens = { path = "../../crates/freecord-design-tokens" }` (nếu app nằm ngoài Cargo workspace như `apps/desktop` đang bị `exclude`).
- Quy ước tên sinh: group/module `snake_case`, hằng `SCREAMING_SNAKE_CASE`; key bắt đầu bằng số thêm tiền tố `_` (ví dụ `spacing::_12`, `radii::_2XL`). Color compile thành `0xRRGGBBAA`; dimension `px` và duration `s`/`ms`(đổi sang giây) thành `f32`; các giá trị CSS/string phức tạp là `&'static str`; palette là `&'static [Color]` / `&'static [f32]`.
- Giữ crate build được khi không có Node.js: `generated.rs` luôn được commit cùng token JSON.
- Root Cargo workspace gồm `crates/*`; `apps/desktop` hiện được exclude khỏi workspace trong root `Cargo.toml` (thay đổi cục bộ của desktop, không gộp vào commit design tokens).

## Work Guidance

- Cần token mới dùng trong native: thêm vào DTCG JSON, regenerate, dùng const/module tương ứng trong crate; không hardcode bảng màu trong app.
- Đổi field `ThemeColors` hoặc cách đặt tên Rust: cập nhật `src/types.rs`, `packages/design-tokens/src/rust.ts` và test TS/Rust tương ứng.
- `Color::rgb_hex()` tiện cho framework lưu màu `u32` dạng `0xRRGGBB` (Rune `theme.rs` dùng `c(0x...)` với sRGB hex).

## Verification

- Chạy `pnpm --filter @freecord/design-tokens test` để kiểm `generated.rs` khớp token JSON.
- `cargo test -p freecord-design-tokens` phải chạy qua pueue group `rust` theo luật chung: submit -> `pueue wait --quiet --status success` -> `pueue log --full`.

## Child DOX Index

Không có child doc.
