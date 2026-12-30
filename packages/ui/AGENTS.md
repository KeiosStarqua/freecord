# packages/ui/ — Reusable React UI components

## Purpose

Package `@freecord/ui` chứa component React dùng lại trong monorepo: bộ shadcn/ui (style `radix-nova`) và toàn bộ item free của Arc (`https://uiarc.dev/components/all`) đã cài qua registry `@uiarc`. Theme của package lấy từ `@freecord/design-tokens`, nên component tự theo `body[data-theme="light"|"ink"]`, `body.dense` và token màu/spacing/radius của Freecord.

## Ownership

- `src/components/*.tsx`: shadcn/ui components (Radix variants; riêng `combobox.tsx` dùng `@base-ui/react`), import `cn` từ package `cn`.
- `src/components/arc/**`: component/block free của Arc (folder `arc/<name>/` với `.tsx` + `.module.css`), `arc/foundation.css` và `arc/motion-tokens.ts`.
- `src/freecord/`: component trình bày thuần của Freecord (props, không import app): `primitives.tsx` (Icon, IconButton, ActionButton, Empty, các field form, SecretField/SecretWords), `avatar*.tsx`, `icons.ts`, và các vùng `shell.tsx`, `chat.tsx`, `panel.tsx`, `friends.tsx`, `voice-stage.tsx`. Giữ `data-act`/`data-id` và class legacy để controller của `apps/web` bắt click; `apps/web/src/app/regions|dialogs` là connector nối dữ liệu. `RailView` thêm nút Discover (`data-act="discover"`, icon Compass, className `server discover`, `chosen` khi đang ở Discover, prop `discover`) mở trang Discover; prop `homeUnread` hiện badge số DM chưa đọc trên nút Home (`data-act="home"`). `SideView` nhận `canSettings` để biến banner cộng đồng thành nút **Community settings** (`data-act="settings"`, pill nhãn trên banner) cho chủ phòng; `canModeration` hiện lối tắt **Moderation queue** cho deputy không phải chủ phòng; chủ phòng chỉ thấy shortcut Invite/Events, thành viên thường thấy thêm Community rules/Moderation queue (nếu deputy)/Leave community. Nút bánh răng brandline là **App preferences** (`data-act="prefs"`), nút sửa hồ sơ ở footer dùng icon bút chì (`Pencil`, `data-act="profile"`); không còn `manage`/`Community menu` cũ.
- Avatar sinh cục bộ bằng DiceBear (`@dicebear/core` + style `lorelei` từ `@dicebear/styles`, không gọi mạng ngoài) trong `src/freecord/avatar-art.ts`; `face(index, seed)` cache SVG theo `value:seed`, `seed` là khóa ổn định của người dùng, `index` 0..7 là preset nữ và 8..15 là preset nam (mỗi nhóm 8 màu/biến thể, `% 16`). `Avatar` truyền `id` làm seed; `AvatarBadge` nhận prop `seed` bắt buộc. Arc `MentionInput` nhận `MentionPerson.avatarNode` để app vẽ avatar cục bộ thay cho `avatar`/`v2Avatar` (URL ngoài `uiarc.dev`).
- Avatar cộng đồng (`communityFace`/`CommunityAvatar`) dùng DiceBear style `shapes` (hình trừu tượng, không mặt người), seed là owner key ổn định, cache SVG theo seed; dùng ở rail cộng đồng và thẻ Discover.
- `src/styles/theme.css`: cầu nối theme — map màu semantic của shadcn và token `--*` của Arc sang biến `@freecord/design-tokens`; là nguồn duy nhất cần sửa khi map thêm token.
- `src/styles/globals.css`: entry CSS đầy đủ cho app dùng riêng package (Tailwind + `tw-animate-css` + `shadcn/tailwind.css` + design tokens + `theme.css` + `arc/foundation.css`).
- `src/lib/`: `utils.ts` re-export `cn`; helper `highlighter.tsx` cho code block. `src/hooks/`: hook dùng bởi component.
- `components.json`: style `radix-nova`, alias `@freecord/ui/*`, registry `@uiarc` và `@uiarc-pro` (đọc `ARC_PRO_TOKEN` từ env, không commit token).
- `test/ui.test.ts`: kiểm export/file tồn tại và ràng buộc map token.

## Local Contracts

- Giữ style `radix-nova` trong `components.json` khi cài/refresh component: Arc viết cho Radix (`asChild`); nếu đổi sang `base-nova`, shadcn CLI sẽ dịch `asChild` thành `render` và làm hỏng type/behavior của Arc.
- Không hardcode palette trong `theme.css`/`globals.css`: mọi màu đi qua token `--bg`, `--side`, `--rail`, `--text`, `--sub`, `--body`, `--border`, `--surface`, `--field`, `--accent`, `--purple`, `--tint`, `--red`, `--green`. Thêm/sửa giá trị trong `packages/design-tokens/src/tokens.ts` rồi chạy `pnpm --filter @freecord/design-tokens build`.
- Trong Tailwind, `--color-accent` / `bg-accent` theo nghĩa shadcn (nền hover = `var(--tint)`); màu accent tím gốc của Freecord vẫn là `var(--accent)`, `--color-highlight`, `bg-purple`/`text-purple`.
- Arc `foundation.css` đặt mặc định light trên `:root`; `theme.css` remap màu/control trên `body` để không phụ thuộc `data-theme` đặt ở `html` và tránh ghi đè biến design-tokens trên `body`.
- Chỉ có item free được cài (142 item trong registry gồm foundation, motion tokens và 139 component/block); item Pro trên trang `components/all` cần `ARC_PRO_TOKEN` và registry `@uiarc-pro`. `arc-skill` không cài vì ghi ra `~/.claude/skills/arc` ngoài repo.
- App dùng `apps/web/styles/tailwind.css` hiện có: import `@freecord/ui/theme.css` và `packages/ui/src/components/arc/foundation.css` sau các import design-tokens, khai báo `@source` tới `packages/ui/src/**/*.{ts,tsx}` (hoặc dùng `globals.css` nếu app mới, không cần Tailwind entry riêng).
- Component shadcn import nhau qua `@freecord/ui/components/*`; component Arc import tương đối trong `arc/`. Consumer dùng `@freecord/ui/components/button`, `@freecord/ui/components/arc/button/button`; bundler phải hỗ trợ `.module.css` (Vite/TanStack Start đã hỗ trợ).
- Component freecord (`src/freecord/*`) nhận action qua `ActionProvider`/`useAct` trong `primitives.tsx` (React `onClick`, giữ `data-act`/`data-id` cho test); không dùng click delegation ngoài DOM. `useAct` chờ promise mà dispatch trả về (nếu có) và gắn `data-loading` + `aria-busy` lên nút cho tới khi xong; `IconButton`/`ActionButton` tự `disabled` khi đang tải, nút raw phải dùng `useAct` hoặc tự merge `data-loading` (CSS spinner nằm trong Tailwind entry của app). `ContextBar` trong `chat.tsx` dùng utility Tailwind trên token (icon + text + `meta` + `cancelLabel`/`tone`), không dùng class `.row` legacy. `AttachmentCard` hiển thị tệp chờ gửi với thumbnail ảnh hoặc icon, tên cắt một dòng, dung lượng, nút xóa và thanh tiến độ upload khi `progress` được truyền. `Media` trong cùng file hiển thị thẻ tệp đã gửi bằng utility Tailwind (icon, tên, `sizeLabel` + phần mở rộng, nút download; class `file` chỉ còn là hook test/e2e). `ChatComposer` dùng chung cho composer kênh cộng đồng và Home DM (khung, `leading` nhận ReactNode, nút trailing/action, send dùng `useAct`/loading); `JumpToLatest` là pill nổi sticky đáy danh sách tin (props `visible`, `unread`, `onJump`; hiện "Jump to latest" hoặc "N new message(s)", màu accent khi có tin mới, fade/translate 200ms, tôn trọng reduced motion, `data-act="jump-latest"`, live region `role="status"`); `composer-menu.tsx` cung cấp `ComposerAddMenu` (menu Radix DropdownMenu neo trên nút `+`, item dispatch qua `useActionDispatch`, giữ `data-act` cho e2e) cho composer cộng đồng; `ChatBubble` có `interactive={false}` và `Avatar` có `interactive={false}` để render tin DM không action cộng đồng.

## Work Guidance

- Cài thêm component: chạy trong `packages/ui`: `pnpm dlx shadcn@latest add <name>` (shadcn) hoặc `@uiarc/<name>` (Arc). Không sửa tay file do CLI sinh trừ khi cần fix tương thích và giữ test xanh.
- Cần thêm component Pro: đặt `ARC_PRO_TOKEN` trong env/.env.local (không commit) rồi `pnpm dlx shadcn@latest add @uiarc-pro/<name>`.
- Sau khi sửa `theme.css`, kiểm CSS compile: `pnpm --filter @freecord/web exec tailwindcss -i ../../packages/ui/src/styles/globals.css -o /tmp/ui-globals.css`.

## Verification

- `pnpm --filter @freecord/ui typecheck`
- `pnpm --filter @freecord/ui test`

## Child DOX Index

Không có child doc.
