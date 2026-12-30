# features/home/ — Home toàn cục (Friends + DM)

## Purpose

UI Home toàn cục giống Discord ở route `/dm` (Friends) và `/dm/$peer` (hội thoại DM), mở từ logo Freecord trên rail hoặc Message của thành viên, không phụ thuộc phòng hay snapshot phòng: danh sách DM có tìm kiếm, Friends (Online/All/Pending/Add Friend), tra User ID, hồ sơ toàn cục và hội thoại chỉ văn bản. Reload giữ nguyên route; nút room/community đưa về `/`.

## Ownership

- `model.ts`: chuẩn hóa `g-snapshot` không tin cậy (validate khóa, bỏ dòng hỏng, không ném lỗi), `bytesLength`, `MAX_DM_BYTES`, helper hiển thị/tên/số chưa đọc; `newIncomingMessages(prev, next)` lọc tin đến mới chưa thấy (bỏ qua outgoing/blocked) để controller báo notification.
- `HomeSide.tsx`: rail phụ Home (`#dm-search`, Friends + badge pending, `#dm-list-items`, mục Discover `data-act="discover"` mở trang Discover, User ID/profile footer). Khi chưa có cộng đồng, thẻ "No communities yet" có primary **Discover communities** (`data-act="discover"`), rồi Find by key (`data-act="directory"`), Join with code (`join`) và Create community (`new`) — danh tính mới tạo có thể khám phá/tham gia cộng đồng mà không phải tạo cộng đồng trước.
- `HomeTop.tsx`: tiêu đề Friends + tab `friend-tab` hoặc tiêu đề hội thoại với nút quay lại (`g-friends`).
- `FriendsHome.tsx`: các trạng thái rỗng/lỗi và tab Online/All/Pending/Add Friend (`#g-your-id`, `#g-friend-id`, `g-lookup`).
- `Conversation.tsx`: dùng chung block chat với kênh cộng đồng (`ChatBubble` chế độ `interactive={false}`, `ChatDate`, `Empty`, `ChatComposer` trong `@freecord/ui/freecord/chat`); `#g-conversation`, composer `#g-draft`, gửi text-only tối đa 2.000 byte, trạng thái blocked/disabled/too-long. Cuộn tin theo cùng hành vi với kênh cộng đồng: luôn hiện cuối khi mở hội thoại, chỉ tự follow tin đến mới khi đang ở gần cuối (≤80px); khi đang đọc tin cũ, tin mới không kéo vị trí mà cộng vào pill `JumpToLatest` (`data-act="jump-latest"`, "1 new message"/"N new messages"); gửi tin của mình thì cuộn về cuối, bấm pill cuộn mượt về cuối (tôn trọng `prefers-reduced-motion`) và xóa số chưa đọc.
- `ProfileForm.tsx`: form hồ sơ toàn cục cho hộp thoại `g-profile`.
- `HomeMain.tsx`/`index.ts`: điều phối idle/loading/error/data và export bề mặt feature.

## Local Contracts

- Chỉ dùng op `g-snapshot`, `g-send`, `g-contact`, `g-profile`, `g-lookup`, `g-mark-read`, `g-presence`; không đọc `room`/`m` cho dữ liệu Home. Dấu đã đọc DM lấy từ `g-snapshot.read` (contract `read_state` toàn cục, owner-only, một row `mark` mỗi peer) nên sống qua reload/container không cần localStorage; controller không dùng `localStorage` cho dấu đã đọc, chỉ gửi `g-mark-read` khi có tin đến mới (không ghi lặp mỗi poll). Hiện diện bạn bè toàn cục: pref `presenceFriends` (Preferences checkbox "Share online presence with friends", mặc định tắt) làm controller gửi `g-presence` mỗi 45s khi tab hiện và gửi `Invisible` khi tắt; `g-snapshot.contacts[].online` (chỉ friend đã xác nhận) được `normalizeHome` ánh xạ sang `online` và hiển thị ở chấm xanh/tab Online — bỏ câu placeholder "not shared yet".
- `g-lookup` trả profile lồng trong `profile`; controller chuẩn hóa `display_name`/`bio` lên `result` và coi `profile` thiếu/rỗng là không tìm thấy. Add friend từ popup thành viên gửi `g-contact` rồi làm mới `g-snapshot` (popup hiện "Cancel friend request" khi mở lại).
- Lỗi thao tác Home (`gActionError`/`gActionErrorTitle`) hiện thành banner riêng có tiêu đề, gợi ý khi người kia chưa mở Freecord, và nút dismiss (`g-dismiss-error`), không còn dải màu tím khó hiểu. Pending chia rõ `Incoming`/`Sent`; empty state có CTA `g-add` (mở tab Add Friend), tab active dùng `bg-tint`.
- Mọi dữ liệu là không tin cậy: render qua React (không `dangerouslySetInnerHTML`), cắt chuỗi hiển thị, khóa phải khớp `^[A-Za-z0-9_-]{16,128}$`.
- DM toàn cục chỉ văn bản, tối đa 2.000 byte, không đính kèm; hiện dòng nhắc trong composer. Người nhận chưa mở global Home vẫn nhận được khi có cộng đồng chung: transport fallback ghi vào `dm` scope cộng đồng (row `global:true`) và `g-snapshot` gộp lại thành hội thoại Home.
- Khung chat Home DM phải giống kênh cộng đồng: dùng `ChatBubble` (`interactive={false}`, `dm`) + `ChatDate` + `Empty` + `ChatComposer` của `@freecord/ui/freecord/chat`, text render qua `esc`; không tự dựng bubble/composer riêng.
- Giữ hook e2e: `data-act` `home`, `g-friends`, `g-add`, `g-open`, `g-accept`, `g-decline`, `g-cancel`, `g-add-friend`, `g-lookup`, `g-copy-id`, `g-profile`, `g-send`, `friend-tab`, cùng `discover`/`directory`/`join`/`new` trong sidebar và thẻ chưa có cộng đồng; id `#dm-search`, `#dm-list-items`, `#g-draft`, `#g-conversation`, `#g-your-id`, `#g-friend-id`.
- Tailwind utility từ design tokens; không thêm dependency/icon mới (dùng lại icon nhúng hiện có).

## Work Guidance

- Đổi class Tailwind hoặc thêm component: chạy `pnpm --filter @freecord/web build:css` và commit `apps/web/src/tailwind.css`.
- Poll `g-snapshot` dùng chung controller (`refreshGlobal`, 1.8 giây khi ở Home, 5 giây khi ngoài Home/ẩn + ETag + wake/visibility) trong `controller.ts`; DM đến khi đang ở cộng đồng/Discover vẫn báo bằng badge rail Home và desktop notification khi tab ẩn (`pref.alerts` + permission).

## Verification

- `pnpm --filter @freecord/web exec tsc --noEmit`
- `pnpm run test:e2e dm` (cần transport g-* và peer; `tests/e2e/10-dm.spec.ts`)

## Child DOX Index

Không có child doc.
