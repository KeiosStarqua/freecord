# features/welcome/ — Onboarding danh tính-first

## Purpose

Màn hình chờ/kết nối và welcome khi chưa có danh tính hoặc lỗi boot. Trong website container, người dùng tạo danh tính trước (không cần cộng đồng), sau đó vào Home để tìm/tham gia cộng đồng công khai bằng owner key hoặc mã mời, hoặc tự tạo cộng đồng.

## Ownership

- `Screen.tsx`: đọc `controller.screen`; hiển thị `Loading` hoặc `Welcome` theo `controller.native`/`vaultCtx`. Các nút:
  - `identity` — Create identity (primary, native chưa có vault)
  - `home` — Open Home (native đã có vault nhưng đang ở welcome do lỗi)
  - `new` — Create community (loopback; native đã có vault ở welcome)
  - `join` — Join with code
  - `directory` — Find a community (tra owner key)
  - `claim` — Check application
  - `unlock` — Unlock identity (khi có `native.vaultToken`)
  - `recover` — Use recovery phrase, `restore` — Open identity file
  - `reload` — Retry connection (chỉ khi có thông báo lỗi)
- Toàn bộ style bằng utility Tailwind trên token (`bg-side`, `border-border`, `text-sub`, `rounded-*`, spacing theo px); không thêm luật vào `ui.css`.
- `Loading` hiển thị `role="status"`/`aria-live="polite"`, spinner tôn trọng reduced motion và đổi hint sau 12 giây; khi không phải splash, card được căn giữa trong `#chat`; `Screen` giữ nguyên flow Welcome khi splash.

## Local Contracts

- Welcome không được bắt tạo cộng đồng trước khi có danh tính; primary native là `data-act="identity"`.
- Giữ `data-act` cho container test: `identity`, `new`, `join`, `directory`, `claim`, `unlock`, `recover`, `restore`, `reload`, `home`.
- Nút async dùng `useAct` để có `data-loading`/`aria-busy`; lỗi boot hiển thị `role="alert"` kèm nút Retry.
- Icon dùng `Icon` trong `src/shared/Icon.tsx` (bộ nhúng hiện có; icon Phosphor mới nên thay dần khi sửa feature).

## Work Guidance

- Sửa class Tailwind: chạy `pnpm --filter @freecord/web build:css` và commit `apps/web/src/tailwind.css`.
- Sửa luồng tạo danh tính/khôi phục: cập nhật `tests/container.ts` (tạo identity không cộng đồng, mở Home, rồi mới tạo cộng đồng).

## Verification

- `pnpm --filter @freecord/web exec tsc --noEmit`
- `pnpm run test:container` (cần `CHROMIUM` nếu Playwright không có browser).

## Child DOX Index

Không có child doc.
