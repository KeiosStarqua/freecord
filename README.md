# Freecord

Ứng dụng cộng đồng dùng River và Freenet. Bản 0.1 là bản thử nghiệm cho nhóm nhỏ. Có mã giao diện, cầu nối chạy trên máy người dùng, bot, webhook, gọi WebRTC, kiểm thử và cách triển khai môi trường phát triển. Chưa đạt tương đương Discord hoặc đủ điều kiện vận hành dịch vụ công cộng.

## Chạy thử trên Ubuntu x86-64

Cần Node.js 22 trở lên, Bash, curl, tar, coreutils và trình duyệt hiện đại. Mình đã chạy bằng Node 24 trên Linux x86-64. Mở terminal trong thư mục đã giải nén rồi chạy

```bash
bash try-freecord.sh
```

Lần đầu script tải hai bản phát hành chính thức Freenet 1.0.0 và riverctl 0.2.37 từ GitHub, kiểm tra SHA-256 rồi lưu trong `.bin`. Không cần sudo, cơ sở dữ liệu, tài khoản hay npm install. Linux cần glibc 2.34 trở lên. Script không cài dịch vụ hệ thống. Mở hai cửa sổ trên máy vừa chạy lệnh.

| Địa chỉ | Vai trò trong dữ liệu thử |
| --- | --- |
| [http://127.0.0.1:8790](http://127.0.0.1:8790) | Kai, chủ Orbit Studio |
| [http://127.0.0.1:8791](http://127.0.0.1:8791) | Mira, thành viên |

1. Gửi từ Kai trong **#general** và xác nhận bên Mira. Di chuột lên tin để mở Reply, React hoặc Thread. Trên màn hình nhỏ dùng nút ba chấm.
2. Trong **#design-lab**, chọn phương án bình chọn. Dùng Ctrl + K để tìm `from:Kai`, `in:general` hoặc `has:file`.
3. Dùng dấu cộng ở tên nhóm kênh để tạo kênh. Bấm ảnh bìa để quản lý vai trò, emoji, quy tắc và bộ lọc.
4. Vào **Direct messages** để nhắn riêng, gửi yêu cầu kết bạn hoặc mời thành viên vào nhóm riêng. Mỗi nhóm riêng là một phòng mã hóa độc lập.
5. Chọn **Lounge**, nhấn **Join voice** ở mỗi cửa sổ và cho phép micro. Dùng tai nghe để tránh hú. Nút bàn phím bật chế độ giữ V để nói khi con trỏ ở ngoài ô nhập. Nút nhạc phát âm báo cho cả cuộc gọi. Bấm đúp vào video để phóng to.
6. Ctrl + C dừng thử nghiệm. Phòng và danh tính thử nằm trong `~/.freecord/lab`. Để thử lại với dữ liệu mới, đặt `LAB_HOME` trỏ đến một thư mục trống khác. Nếu lần tạo mẫu bị ngắt, cũng dùng cách này.

Lab dùng một tiến trình freenet-core thật ở chế độ local và nhiều danh tính River độc lập. Các nhân vật, hội thoại và tranh mẫu chỉ được tạo trên máy. Những người dùng mẫu khác không tự trả lời. Môi trường thử không tham gia mạng Freenet công cộng.

## Dùng với peer Freenet của bạn

1. Cài và khởi động peer bằng [Freenet Quickstart](https://freenet.org/quickstart/). Kiểm tra cổng WebSocket trên loopback, mặc định 7509. Một peer có thể cần thời gian để kết nối.
2. Cài [riverctl](https://github.com/freenet/river/blob/main/cli/README.md) tương thích với thế hệ hợp đồng River hiện hành. Bản cài của lab ưu tiên `.bin/riverctl`. Nếu dùng bản hệ thống mới hơn, chỉ định đường dẫn qua biến môi trường `RIVERCTL`. Khi Freenet hoặc River cập nhật, kiểm tra lại bằng các bài test. Giữ cơ chế cập nhật peer của bản cài chính thức.
3. Chạy lệnh dưới đây trong thư mục mã nguồn.

```bash
node server.mjs
```

Mở [http://127.0.0.1:8788](http://127.0.0.1:8788). Chọn **Create community** để tạo phòng mặc định mã hóa hoặc **Join with code** để dán mã mời River. **Invite people** tạo mã dùng lại tới khi bị thu hồi và liên kết `/?invitation=...` mở sẵn hộp thoại tham gia với mã đã điền. Khi chạy trong website container trên Freenet, liên kết dùng dạng `https://freenet.org/open#<contract-key>/?invitation=...`; mỗi người nhận tự tạo khóa thành viên riêng khi tham gia (cùng một liên kết không dùng chung danh tính). Gửi liên kết hoặc mã qua kênh riêng. Mỗi người chạy Freecord và peer của mình; nếu chạy local thì liên kết `127.0.0.1` chỉ mở được trên máy tạo.

Không gửi dữ liệu nhạy cảm trong giai đoạn thử nghiệm. Chỉ tạo phòng public khi đồng ý công khai nội dung. Tên phòng trong danh sách CLI có thể cũ sau khi đổi tên. Giao diện ưu tiên tên trong bản cập nhật do chủ phòng ký.

### Cấu hình

| Biến môi trường | Mặc định và tác dụng |
| --- | --- |
| `PORT` | 8788, cổng HTTP loopback của ứng dụng |
| `FREENET_PORT` | 7509, cổng API peer trên cùng máy |
| `FREECORD_HOME` | `~/.freecord/river`, hồ sơ riverctl chứa khóa. Không dùng chung đồng thời với tiến trình khác |
| `RIVERCTL`, `FREENET` | Đường dẫn thực thi. Nếu trống, tìm trong `.bin` rồi PATH |
| `FREECORD_ICE` | Mảng JSON RTCIceServer. Mặc định rỗng. Có thể cung cấp STUN hoặc TURN do bạn kiểm soát. Tránh đưa thông tin bí mật vào Git |
| `LAB_HOME`, `LAB_PORT`, `LAB_PEER_PORT` | Thư mục lab, cổng đầu tiên của cặp HTTP 8790–8791 và cổng peer 17509 |
| `FREECORD_BOT_HOME` | `~/.freecord/bot`, hồ sơ riêng cho bot |

Trên Windows hoặc macOS, cài Node, Freenet và riverctl theo hướng dẫn chính thức rồi dùng `node server.mjs` hoặc `node scripts/lab.mjs`. Chỉ Linux x86-64 đã được thử. Windows có giới hạn độ dài đối số dòng lệnh thấp hơn, có thể chặn một số tệp.

## Điều khiển bằng CLI (cho Agent, không cần Web UI)

`scripts/cli.mjs` gọi cùng các hành động như giao diện và in JSON ra stdout. Nếu một server Freecord đang chạy ở loopback, CLI tự dùng API của server đó (an toàn với hồ sơ đang mở). Nếu không có server, CLI nối trực tiếp peer Freenet bằng `Client` native; khi đó không được chạy chung hồ sơ với tiến trình khác.

```bash
node scripts/cli.mjs --help
node scripts/cli.mjs rooms
node scripts/cli.mjs create "My room" --nick An
node scripts/cli.mjs invite <room>
node scripts/cli.mjs accept '<FC2....>' --nick Binh
node scripts/cli.mjs snapshot <room>
node scripts/cli.mjs send <room> "hello" --channel general
node scripts/cli.mjs send <room> "reply" --reply <message-id>
node scripts/cli.mjs react <room> <message-id> 🔥
node scripts/cli.mjs vote <room> <message-id> 0
node scripts/cli.mjs dm <room> <target-key> "private"
node scripts/cli.mjs call snapshot '{"room":"<room>"}'
```

Chọn server cụ thể bằng `--server http://127.0.0.1:8790` (lab dùng 8790 cho Kai và 8791 cho Mira), hoặc ép nối trực tiếp bằng `--native`. Biến môi trường: `FREECORD_URL`/`PORT` cho server, `FREECORD_HOME` (mặc định `~/.freecord/v2`) và `FREENET_PORT` (mặc định 7509) cho native. Mã mời `FC2.` và receipt `FCA2.` chỉ in ra khi bạn yêu cầu tạo/áp dụng; đừng ghi chúng vào log công khai.

## Danh tính, lưu trữ và giới hạn

- Trong Freecord, một cộng đồng là một River room. Kênh là cách nhóm nội dung trong phòng. **Mọi thành viên phòng đều có thể đọc dữ liệu mọi kênh của phòng.** Mọi thông báo, sự kiện và trạng thái giơ tay trong room cũng chia sẻ phạm vi này. Muốn tách quyền đọc, tạo phòng mã hóa riêng và chỉ mời đúng người.
- River quản lý khóa, mã hóa phòng riêng và DM, chữ ký, cấm thành viên và quyền deputy. Thành viên có khóa riêng theo phòng. Quyền deputy gắn với nhánh mời. Vai trò giao diện, chế độ chậm, ẩn bài, chặn cục bộ và bộ lọc từ chỉ có hiệu lực trong Freecord.
- Giới hạn mặc định khi tạo mới là 500 mục gần nhất, mỗi mục tối đa 64.000 byte. Một tệp kênh tối đa 512 KiB có thể dùng nhiều mục. DM giới hạn 8.000 byte tệp. Phòng River cũ có thể có giới hạn thấp hơn. Ảnh lớn có thể bị nén. Các mảnh tệp đã tải vẫn có thể còn trong phòng khi xóa tin, hủy hoặc lỗi giữa chừng.
- Cửa sổ lịch sử có thể loại tin, lượt bình chọn, thay đổi vai trò, cấu hình kênh, hồ sơ hoặc mảnh tệp. Ghim không kéo dài thời gian lưu. Dùng **Export visible messages** để xuất tin cộng đồng đang đọc được, không bao gồm DM. Xuất ra JSON rõ, giữ kín tệp.
- Khóa của riverctl và bản đệm tin gửi có thể được lưu rõ trên đĩa. Đóng ứng dụng trước khi sao lưu thư mục hồ sơ vào nơi mã hóa. Đọc [hướng dẫn identity của River](https://github.com/freenet/river/blob/main/cli/README.md) khi chuyển sang máy khác. Không gửi tệp khóa cho ai. Trình duyệt giữ bản nháp, bố cục, tùy chọn và dấu đã đọc trong localStorage. Website container chạy trong iframe sandbox không có localStorage nên khóa riêng được mã hóa và lưu trong một contract Freenet riêng; fragment `#vault=` chỉ giữ khóa vault ngẫu nhiên để tự mở khóa khi reload (không chứa seed hay passphrase), và fragment kiểu cũ tự động được di chuyển sang contract vault. Khi danh tính được tạo lần đầu, Freecord tự tạo backup với passphrase sinh sẵn và cho tải hoặc sao chép cả passphrase lẫn nội dung backup; menu **Save encrypted identity file** tạo backup mới để chuyển máy hoặc dự phòng. File backup tự chứa passphrase nên khôi phục chỉ cần chọn file, không hỏi passphrase; hãy giữ file backup kín như khóa riêng.
- Chỉ chạy trên máy cá nhân đáng tin cậy. Không mở cổng HTTP, cổng điều khiển Freenet ra LAN/Internet, không chạy sau reverse proxy công khai. Tiến trình cùng máy có thể truy cập API cục bộ. Văn bản và lời mời đi qua đối số của riverctl, có thể lộ cho người có quyền xem tiến trình.
- Gọi trực tiếp có thể tiết lộ IP. Cần hạ tầng TURN phù hợp nếu NAT không cho kết nối trực tiếp. Không có TURN mặc định trong chế độ peer. Lab chỉ có STUN nội bộ loopback. Máy chủ TURN và danh tính của bạn do bạn quản lý. Chưa có SFU hay bảo đảm chống mất kết nối.

## Phát triển và kiểm thử

```bash
npm test
npm run test:integration
npm run test:network
npm install --no-save --ignore-scripts playwright@1.55.1
npx playwright install chromium
npm run test:browser
```

Hai bài test đầu sau unit test cần cả hai chương trình Freenet và River trên PATH hoặc trong `.bin`. Browser test chạy trên peer local, tự tạo và xóa thư mục tạm. Có thể đặt `CHROMIUM` thành đường dẫn trình duyệt tương thích. Không chạy test trên dữ liệu người dùng. Test mạng khởi tạo hai peer cô lập trên loopback, có thể chậm do không có bản ghi trỏ đến thế hệ hợp đồng công cộng.

Xem [bảng tính năng](docs/COVERAGE.md), [thiết kế và bot](docs/ENGINEERING.md) và [báo cáo xác minh](docs/VERIFICATION.md).
