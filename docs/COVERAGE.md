# Bảng đối chiếu Freecord 0.1

Đây là bảng đối chiếu theo nhóm hành vi, không có mẫu số đủ tin cậy để tính phần trăm tương đương Discord. “Có” là có đường sử dụng trong mã. Xem VERIFICATION.md để biết đường nào đã được chạy thử. “Một phần” chỉ rõ giới hạn. “Chưa có” là phần chưa triển khai. Các dịch vụ tài chính, quảng cáo, đối tác cần cả hạ tầng và thỏa thuận thương mại. Không có nút thanh toán hoặc giao dịch giả.

| Nhóm | Trạng thái | Freecord 0.1 |
| --- | --- | --- |
| Danh tính | Một phần | Danh tính toàn cục tạo trước khi có cộng đồng (website container: vault contract + recovery phrase BIP-39 24 từ + backup v4; loopback: seed toàn cục), hồ sơ toàn cục (tên hiển thị, bio), nickname theo phòng, 8 avatar dựng sẵn, trạng thái thủ công. Không có MFA, QR, quản lý phiên hoặc khôi phục qua email |
| Cộng đồng | Có | Tạo phòng mã hóa hoặc công khai, chuyển phòng, cấu hình tên, luật và giới hạn lịch sử, bật **Public community** (`openJoin`: hiện trên Discover, ai cũng tham gia ngay; tắt sẽ xoay epoch), rời phòng cho thành viên |
| Mời thành viên | Một phần | Mã mời River và liên kết Freenet `http://freenet.localhost/v1/contract/web/<contract-key>/#join=...` và `https://freenet.org/open#<contract-key>/?join=...` điền sẵn mã (vẫn đọc `?invitation=`/`#invite=` cũ), mỗi lần tham gia tạo danh tính riêng, lời mời qua DM. Chưa có URL tùy chỉnh, giới hạn lượt dùng theo chính sách hoặc thống kê người mời |
| Kênh | Một phần | Danh mục, thu gọn, tạo, sửa, xóa khỏi bố cục, text, forum, announcement, voice và stage. Chưa có quyền đọc từng kênh, sắp xếp kéo thả hay follow announcement liên server |
| Nhắn tin | Có | Đăng tin, trả lời, sửa, xóa tin của mình, phản ứng, bỏ phản ứng, ghim bởi chủ phòng, lưu cục bộ, sao chép, liên kết trên máy |
| Định dạng | Một phần | Đậm, nghiêng, gạch ngang, spoiler, liên kết, code, nhắc tên bằng văn bản và liên kết kênh; composer gợi ý thành viên khi gõ `@`. Thiếu Markdown đầy đủ, xem trước URL và mention role |
| Thảo luận | Một phần | Thread một cấp, forum theo bài và số phản hồi. Chưa có thread riêng, tag forum, khóa bài hoặc tự lưu trữ |
| Phương tiện | Một phần | FreeMedia v1: ảnh ≤ 20 MiB (WebP re-encode + thumbnail), tệp ≤ 100 MiB, object contract bất biến, RS 8+2, mã hóa AES-256-GCM cho community private/DM trong cộng đồng, probe/repair/custodian CLI; legacy data URL/part vẫn đọc. Thiếu: browser store bền qua reload, UI pin/probe/custodian, DM trang Home đính kèm, control offer qua Freenet, 3+ peer offline proof, audit độc lập, quét malware |
| Emoji | Một phần | Emoji Unicode, reaction và emoji ảnh do chủ phòng thêm. Thiếu cửa hàng sticker và tìm GIF trực tuyến |
| Tin riêng | Một phần | Home toàn cục ở route `/dm` và `/dm/<peer>` (từ logo ở rail hoặc Message của thành viên, không phụ thuộc phòng, dùng được khi chưa có cộng đồng, reload giữ trang): Friends (Online/All/Pending/Add Friend, tra User ID, hồ sơ toàn cục), danh sách DM có tìm kiếm, hội thoại với composer giới hạn 2.000 byte, số chưa đọc. Bạn bè chia sẻ hiện diện toàn cục opt-in hiện trên tab Online/chấm xanh khi bật pref `presenceFriends` (heartbeat 45s, TTL 95s). DM toàn cục chỉ văn bản (chưa có tệp/đính kèm), chưa có group DM. DM trong phòng cũ vẫn còn trong dữ liệu nhưng không còn hub riêng |
| Quan hệ | Một phần | Bạn bè toàn cục qua contacts + mailbox (gửi, đồng ý, từ chối, rút yêu cầu, trạng thái blocked); DM tới thành viên chưa mở global Home fallback qua `dm` scope cộng đồng chung (như River) và được `g-snapshot` gộp vào Home; lời mời từ popup thành viên phòng chỉ khi uid đã được xác minh chữ ký, chặn cục bộ trong phòng. Chưa có gợi ý bạn hay đồng bộ điện thoại |
| Tìm kiếm | Một phần | Tìm văn bản, from, in, has:file, hộp thư nhắc tên và DM trong lịch sử đang có. Chưa có chỉ mục toàn mạng |
| Thông báo | Một phần | Số chưa đọc theo kênh, đánh dấu đã đọc, tắt thông báo, notification trình duyệt khi tab ở nền (gồm DM toàn cục ở Home), badge DM chưa đọc trên rail Home khi đang ở cộng đồng/Discover. Chỉ khi app đang mở, không có push khi đã đóng |
| Sự kiện | Một phần | Thời gian địa phương, lịch sắp tới, RSVP và bỏ phiếu có hạn. Chưa có nhắc lịch, lặp định kỳ, thống kê tham dự |
| Voice | Một phần | WebRTC mesh, micro, mute/deafen, giữ V để nói, điều chỉnh âm lượng từng người, 4 âm thanh tổng hợp, khử nhiễu theo khả năng trình duyệt. Chưa có SFU, vùng máy chủ, tự chuyển tuyến hoặc thử tải lớn |
| Video | Một phần | Camera hoặc chia sẻ màn hình thông qua thay track, phóng to video. Chưa có đồng phát camera và màn hình, âm thanh hệ thống, nền ảo, Go Live quy mô lớn hoặc clip |
| Stage | Một phần | Chủ phòng và vai trò được chọn phát sau khi vào, người nghe giơ tay. Chưa có hàng chờ duyệt diễn giả, kiểm soát phát ở SFU hoặc ghi hình |
| Quản trị River | Có | Danh tính bằng khóa đầy đủ cho quyết định chủ phòng, cấp và thu hồi deputy, ban theo quan hệ mời của River, xem danh sách ban |
| Quy tắc Freecord | Một phần | Một vai trò hiển thị mỗi người, màu, giới hạn đăng, timeout, lọc cụm từ, chế độ chậm, ẩn tin. Client khác có thể bỏ qua. Chưa có ma trận permission, kế thừa, nhiều role hay chuyển ownership |
| An toàn và kiểm toán | Một phần | Xem thay đổi do chủ phòng đăng còn trong cửa sổ lịch sử. Thiếu nhật ký bất biến, chống raid, AutoMod đầy đủ, khiếu nại, kiểm duyệt hình ảnh, bảo vệ trẻ em và Family Center |
| Bot và webhook | Một phần | Lớp Bot dùng danh tính River riêng, lệnh mẫu và webhook POST loopback giới hạn một kênh. Thiếu OAuth2, gateway Discord, app directory, lệnh có UI, thanh toán và sandbox cho bên thứ ba |
| Cài đặt | Một phần | Community settings là trang riêng `/settings/<section>` (chỉ chủ phòng; banner cộng đồng mở thẳng trang, modal Community menu cũ đã xoá; mỗi route một section General/Discover listing/Access & limits/History preservation cùng nhóm Manage/Tools cho roles, emoji, applications, reports, moderation, audit, export, contracts, directory, claim, game; validation inline, save bar, reload giữ route/section); 3 theme, mật độ tin, phím tắt, bố cục nhỏ, giao diện tiếng Anh, xuất JSON tin phòng; **Debug details** trong Preferences và panel Debug live trên giao diện chính (kênh, Home, Discover) hiển thị ngữ cảnh đang xem, Community/Channels/Message storage đang dùng contract ID nào kèm policy version, rows/records và giới hạn lịch sử (chỉ từ snapshot đã tải). Thiếu bản địa hóa đa ngôn ngữ và kiểm định accessibility |
| Khả năng lưu trữ | Một phần | Hợp đồng River và localStorage; **Preserve channel history (opt-in)** trong Community settings lưu backup manifest cục bộ (session-local) và đăng ký contract id với delegate nền `freecord-preserve-delegate` (GET/SUBSCRIBE theo wakeup 3600s, cần quyền Background) cùng op `preserve-refresh` verify/PUT lại contract thiếu; trạng thái bật/tắt lưu theo identity trong scope `ext` nên giữ qua reload container, mặc định tắt, không đảm bảo tồn tại vĩnh viễn, không có replication nhiều node, delegate không PUT và chưa kiểm wakeup thật trên peer; dấu đã đọc DM toàn cục lưu trong contract `read_state` owner-only (sống qua reload kể cả container không có localStorage); website container mã hóa danh tính trong contract Freenet riêng, fragment chỉ giữ token vault dẫn xuất (fragment cũ tự động di chuyển). Danh tính mới có recovery phrase BIP-39 24 từ và backup v4 Argon2id/AES-GCM không chứa khóa; khôi phục bằng phrase hoặc file, migrate v3→v4. Hết cửa sổ lịch sử có thể làm mất cả bố cục khi chủ phòng vắng lâu. Chưa có đồng bộ nhiều thiết bị tự động, key rotation hay phục hồi toàn bộ lịch sử |
| Hiện diện | Một phần | Thông báo cuộc gọi có hạn, trạng thái tự đặt trong cộng đồng, và hiện diện bạn bè toàn cục opt-in (row `presence` trong `ext` scope của global key, TTL 95s kiểm lúc đọc). Thiếu typing indicator toàn mạng, hiện diện chính xác và Rich Presence |
| Discovery và onboarding | Một phần | Onboarding danh tính-first: tạo danh tính trước, vào Home không cần cộng đồng; trang **Discover** ở `/discover` (tab Home/Gaming/Music/Entertainment/Science & Tech/Education/Student Hubs/Art/Social/Sports/Other, tìm kiếm, thẻ cộng đồng, trạng thái loading/empty/error) đọc contract thư mục chung `freecord-discover` (chủ phòng ký, tối đa 512 mục); chủ phòng bật **Public community** trong Community settings hoặc bấm **Make public** / **Edit listing** / **Hide from Discover** ở mục **Your communities** của sidebar Discover để liệt kê kèm mô tả/danh mục/tag/ngôn ngữ, người khác bấm **Join community** để vào ngay; tắt Public ẩn mục và xoay epoch. Vẫn còn tìm cộng đồng đã liệt kê bằng owner key (`lookup`/`apply`/receipt) hoặc tham gia bằng mã mời. Thiếu: lọc spam/kiểm duyệt thư mục, đề xuất server, mẫu đăng ký, câu hỏi onboarding, Server Guide và Server Insights |
| Game và ứng dụng chung | Chưa có | Activities, overlay trò chơi, xem chung, nghe chung, tích hợp console, Spotify, Twitch, YouTube và liên kết tài khoản |
| Client native | Chưa có | Ứng dụng Windows/macOS/Linux đóng gói, iOS, Android, tự cập nhật ứng dụng, phím tắt toàn hệ thống và đồng bộ push |
| Sản phẩm thương mại | Chưa có | Nitro, Basic, Boost, Shop, quà tặng, trang trí hồ sơ thương mại, Orbs, Quests, quảng cáo, subscription, payout, hóa đơn, thuế và hoàn tiền |
| Vận hành công cộng | Chưa có | Dịch vụ danh tính, xử lý khiếu nại lạm dụng, SLA, kiểm toán bảo mật, phân phối đa vùng, thử tải, tương thích API Discord và quy trình khôi phục sự cố |

## Kind contract mới (v0.3, mức contract)

Thư mục Discover dùng một contract riêng đã đóng băng là `contracts/discover` (`freecord-discover.wasm`, hash ghi ở `discover.hash` trong `packages/contract-artifacts/contracts.json`), không phải kind mới của `freecord.wasm`. Contract này gộp mục theo owner (mới nhất theo `updated`, chữ ký owner bắt buộc), giữ tối đa 512 mục và giữ tombstone `open:false` để mục cũ không hồi sinh. Chưa có chống spam/duyệt nội dung; đây là giới hạn đã biết trước khi mở thư mục cho mạng công cộng.

Contract WASM đã có thêm 32 kind kiểm tra dữ liệu và quyền ghi, nhưng **chưa có client/UI/SDK nối vào**; chỉ có unit test hook trong `contracts/freecord/src/kinds/`. Chưa kiểm e2e qua peer. Hook chỉ thấy một entry nên các ràng buộc xuyên nhiều dòng (ai là guardian/thành viên thật, role không trùng vị trí, `uses` chỉ tăng, người dùng có sở hữu vật phẩm khi `equip`, quyền sửa sự kiện của tác giả khác, tham chiếu case/role tồn tại) vẫn phải do lớp model phía client kiểm.

| Miền | Kind | Ghi chú giới hạn |
| --- | --- | --- |
| Danh tính | `identity`, `devices`, `recovery`, `contacts`, `mailbox`, `group_dm`, `read_state`, `preferences` | `mailbox` mở cho người ngoài (policy write/deny vẫn áp dụng); `purge` chỉ là marker; guardian/nhóm DM chưa được ép ở contract |
| Quản trị | `permissions`, `invites`, `automod`, `appeals`, `onboarding`, `discovery`, `directory`, `case_log` | `uses` của invite do chủ phòng tự khai; `directory` cần khóa bootstrap quyết định ai được ghi |
| Nội dung | `threads`, `forum`, `attachments`, `blob`, `archive`, `emoji`, `stickers`, `soundboard` | `blob` kiểm id = SHA-256 nhưng một instance bị trần 6 MB (~4 MB dữ liệu); `attachments` liệt kê tối đa 256 chunk (~16 MB) mỗi entry; sticker lottie không kiểm script ở contract |
| Ứng dụng | `applications`, `bots`, `app_directory`, `calendar`, `subscriptions`, `marketplace`, `entitlements`, `activities_app` | Không có thanh toán; `price_credits` là điểm phi tiền tệ; `verified` chỉ chủ directory đặt được |

## Rủi ro quan trọng nhất trước khi mở thử nghiệm công cộng

1. Tách cấu hình cộng đồng khỏi vòng lưu tin. Dùng trạng thái lâu dài có phiên bản, quy tắc hợp nhất có kiểm thử khi phân vùng mạng và khả năng phục hồi cho người mới tham gia.
2. Tách phòng theo miền truy cập và buộc quyền tại hợp đồng. Kiểm tra thu hồi, đổi khóa và lịch sử cũ. Không dùng một role giao diện làm biên riêng tư.
3. Thay việc gọi CLI cho mỗi snapshot bằng subscription lâu dài, có xử lý reconnect và cách đối soát sau mất kết nối. Đo CPU, độ trễ, độ mất tin và chi phí dữ liệu.
4. Kiểm thử hai mạng thật, nhiều NAT, TURN, lỗi thiết bị và mức tải cuộc gọi. Kiểm tra an toàn nội dung và quy trình báo cáo trước khi mở discovery.
5. Đánh giá quyền riêng tư, lưu trữ khóa, nội dung tệp và các dịch vụ thanh toán riêng trước khi bật tính năng thương mại.

## Tài liệu nền

- [Discord Beginner’s Guide](https://support.discord.com/hc/en-us/articles/360045138571)
- [Server Settings, Roles, Integrations, Discovery and Invites](https://support.discord.com/hc/en-us/categories/200404378)
- [Discord Forum Channels](https://support.discord.com/hc/en-us/articles/6208479917079)
- [Soundboard](https://support.discord.com/hc/en-us/articles/12612888127767)
- [Nitro and Basic](https://support.discord.com/hc/en-us/articles/115000435108)
- [Quests](https://support.discord.com/hc/en-us/articles/22225719947543)
- [River CLI](https://github.com/freenet/river/blob/main/cli/README.md)
- [Freenet Quickstart](https://freenet.org/quickstart/)
