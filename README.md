# Freecord

Ứng dụng cộng đồng chạy cục bộ trên Freenet (bản 0.2 native): contract Rust/WASM lưu trạng thái cộng đồng, client web loopback, website container, CLI JSON cho agent, bot/webhook, gọi WebRTC, kiểm thử và công cụ phát triển. Chưa đạt tương đương Discord hoặc đủ điều kiện vận hành dịch vụ công cộng.

## Cấu trúc monorepo

Freecord là hybrid monorepo: **pnpm Workspaces + Turborepo** cho JavaScript/TypeScript và **Cargo Workspace** cho Rust/Freenet contracts. Hai hệ build độc lập nhưng chung repository; Turborepo nối contract WASM với frontend qua `@freecord/contract-artifacts`.

```text
apps/       web (UI loopback TanStack Start/React), website (container tĩnh), cli, bot, desktop (Rune native)
packages/   sdk, transport, crypto, contract-artifacts, config, design-tokens
contracts/  freecord (Rust/WASM), discover (thư mục công cộng toàn mạng), registry, media-object, vault-delegate, preserve-delegate
crates/     freecord-design-tokens (Rust crate sinh tự động từ DTCG cho native client)
tools/      dev-server, lab (peer/seed/STUN/build website), scripts
tests/      model, contract, integration, network, browser, container
docs/       ENGINEERING, COVERAGE, VERIFICATION, giấy phép
```

Quan hệ package chính: `@freecord/crypto` (keys/codec) → `@freecord/transport` (native/transport/browser) → `@freecord/sdk` (client/integrations) → `@freecord/cli`, `@freecord/bot`; `apps/web` export model qua `@freecord/web/model`; `@freecord/contract-artifacts` xuất `dist/freecord.wasm`, `dist/freecord-discover.wasm` (và các artifact phụ) mà transport và website dùng. `@freecord/design-tokens` lưu design system dưới dạng JSON DTCG trong `packages/design-tokens/tokens/*.json` và sinh code tự động bằng `pnpm --filter @freecord/design-tokens build`: `src/tokens.ts`, `tokens.css` (biến theme/layout), `tailwind.css` (theme Tailwind v4, variant, utility) mà `apps/web` import trực tiếp, và crate Rust `crates/freecord-design-tokens` cho client native.

`apps/desktop/` là client desktop native viết bằng Rust trên Rune (Cargo workspace riêng, không đụng workspace contracts): nói chuyện trực tiếp với node Freenet qua WebSocket API native và đọc chung hồ sơ `~/.freecord/v2/identity-v2.json`; MVP xem/gửi tin cơ bản, chưa có DM/media/onboarding. Xem `apps/desktop/README.md`.

## Chạy thử trên Ubuntu x86-64

Cần Node.js 22 trở lên, Bash, curl, tar, coreutils và trình duyệt hiện đại. Mình đã chạy bằng Node 24 trên Linux x86-64. Mở terminal trong thư mục repository rồi chạy:

```bash
bash tools/scripts/try-freecord.sh   # hoặc pnpm run lab
```

Lần đầu script cài dependency nếu thiếu, tải hai bản phát hành chính thức Freenet 1.0.0 và fdev 1.0.0 từ GitHub, kiểm tra SHA-256 rồi lưu trong `.bin`. Không cần sudo, cơ sở dữ liệu hay tài khoản. Script không cài dịch vụ hệ thống. Mở hai cửa sổ:

| Địa chỉ | Vai trò trong dữ liệu thử |
| --- | --- |
| [http://127.0.0.1:8790](http://127.0.0.1:8790) | Kai, chủ Orbit Studio |
| [http://127.0.0.1:8791](http://127.0.0.1:8791) | Mira, thành viên |

1. Gửi từ Kai trong **#general** và xác nhận bên Mira. Trên màn hình nhỏ dùng nút ba chấm.
2. Trong **#design-lab**, chọn phương án bình chọn. Dùng Ctrl + K để tìm `from:Kai`, `in:general` hoặc `has:file`.
3. Dùng dấu cộng ở tên nhóm kênh để tạo kênh. Bấm ảnh bìa để quản lý vai trò, emoji, quy tắc và bộ lọc.
4. Vào **Direct messages** để nhắn riêng, gửi yêu cầu kết bạn hoặc mời thành viên vào nhóm riêng. Mỗi nhóm riêng là một phòng mã hóa độc lập.
5. Mở **Community settings** (pill **Community settings** trên banner cộng đồng, trang `/settings/discover`) ở một phòng, bật **Public community** (kèm mô tả, danh mục, tag) rồi lưu — hoặc vào **Discover**, bấm **Make public** ở mục **Your communities** trong sidebar. Ở cửa sổ kia mở biểu tượng la bàn **Discover** trên rail để thấy thẻ cộng đồng và bấm **Join community**; người mới vào ngay mà không cần mã mời hay duyệt đơn.
6. Chọn **Lounge**, nhấn **Join voice** ở mỗi cửa sổ và cho phép micro. Dùng tai nghe để tránh hú. Nút bàn phím bật chế độ giữ V để nói khi con trỏ ở ngoài ô nhập. Nút nhạc phát âm báo cho cả cuộc gọi. Bấm đúp vào video để phóng to.
7. Ctrl + C dừng thử nghiệm. Phòng và danh tính thử nằm trong `~/.freecord/lab-v2`. Để thử lại với dữ liệu mới, đặt `LAB_HOME` trỏ đến một thư mục trống khác.

Lab dùng một tiến trình freenet-core thật ở chế độ local và nhiều danh tính Freecord độc lập. Các nhân vật, hội thoại và tranh mẫu chỉ được tạo trên máy. Những người dùng mẫu khác không tự trả lời. Môi trường thử không tham gia mạng Freenet công cộng.

## Dùng với peer Freenet của bạn

1. Cài và khởi động peer bằng [Freenet Quickstart](https://freenet.org/quickstart/). Kiểm tra cổng WebSocket trên loopback, mặc định 7509. Một peer có thể cần thời gian để kết nối.
2. Chạy lệnh dưới đây trong thư mục mã nguồn:

```bash
node tools/dev-server/server.mjs   # hoặc pnpm start
```

Mở [http://127.0.0.1:8788](http://127.0.0.1:8788). Trong website container, chọn **Create identity** để tạo danh tính trước — không cần cộng đồng; sau khi lưu 24 từ khôi phục, bạn vào Home để **Find a community** (cộng đồng công khai đã liệt kê, bằng owner key), **Join with code** để dán mã mời `FC2.`, hoặc **Create community** để tạo phòng mặc định mã hóa. **Invite people** tạo mã dùng lại tới khi bị thu hồi và liên kết chia sẻ duy nhất gồm hai dạng: `http://freenet.localhost/v1/contract/web/<contract-key>/#join=...` (mở trực tiếp trong trình duyệt Freenet) và `https://freenet.org/open#<contract-key>/?join=...` (liên kết cũ `?invitation=...` vẫn đọc được), cả hai mở sẵn hộp thoại tham gia với mã đã điền; mỗi người nhận tự tạo khóa thành viên riêng khi tham gia (cùng một liên kết không dùng chung danh tính). Trong website container, `<contract-key>` lấy từ đường dẫn trang; khi chạy loopback, lấy từ `FREECORD_WEBSITE_KEY` hoặc mục `freecord` trong `fdev website list` (không có key thì ẩn liên kết, chỉ còn mã mời). Gửi liên kết hoặc mã qua kênh riêng. Mỗi người chạy Freecord và peer của mình.

Mở **Discover** (biểu tượng la bàn trên rail hoặc mục Discover trong Home) để xem các cộng đồng đang **Public**: có tab danh mục (Home, Gaming, Music, Entertainment, Science & Tech, Education, Student Hubs, Art, Social, Sports, Other), ô tìm kiếm và thẻ cộng đồng. Chủ phòng bật **Public community** trong **Community settings** (`/settings/discover`), hoặc vào **Discover** → mục **Your communities** ở sidebar → **Make public** (điền mô tả, danh mục, tag, mã ngôn ngữ) để đưa cộng đồng lên Discover; **Edit listing** để sửa và **Hide from Discover** để ẩn. Người khác bấm **Join community** để vào ngay, không cần mã mời hay chờ duyệt. Tắt **Public community** hoặc **Hide from Discover** sẽ ẩn cộng đồng khỏi Discover và xoay khóa epoch để mã mời công khai cũ hết hiệu lực; thành viên hiện tại vẫn đọc/ghi tiếp. Cộng đồng private vẫn dùng mã mời hoặc quy trình `lookup`/`apply`/receipt như trước.

Không gửi dữ liệu nhạy cảm trong giai đoạn thử nghiệm. Chỉ tạo phòng public khi đồng ý công khai nội dung. Tên phòng trong danh sách CLI có thể cũ sau khi đổi tên. Giao diện ưu tiên tên trong bản cập nhật do chủ phòng ký.

### Cấu hình

| Biến môi trường | Mặc định và tác dụng |
| --- | --- |
| `PORT` | 8788, cổng HTTP loopback của ứng dụng; website dev dùng 8789 |
| `FREENET_PORT` | 7509, cổng API peer trên cùng máy |
| `FREECORD_HOME` | `~/.freecord/v2`, hồ sơ khóa của người dùng. Không dùng chung đồng thời với tiến trình khác |
| `FREENET`, `FDEV` | Đường dẫn thực thi. Nếu trống, tìm trong `.bin` rồi PATH |
| `FREECORD_ICE` | Mảng JSON RTCIceServer. Mặc định rỗng. Có thể cung cấp STUN hoặc TURN do bạn kiểm soát. Tránh đưa thông tin bí mật vào Git |
| `LAB_HOME`, `LAB_PORT`, `LAB_PEER_PORT` | Thư mục lab, cổng đầu tiên của cặp HTTP 8790–8791 và cổng peer 17509 |
| `FREECORD_BOT_HOME` | `~/.freecord/bot`, hồ sơ riêng cho bot |

Trên Windows hoặc macOS, cài Node, Freenet và fdev theo hướng dẫn chính thức rồi dùng `node tools/dev-server/server.mjs` hoặc `node tools/lab/lab.mjs`. Chỉ Linux x86-64 đã được thử. Windows có giới hạn độ dài đối số dòng lệnh thấp hơn, có thể chặn một số tệp.

## Điều khiển bằng CLI (cho Agent, không cần Web UI)

`apps/cli/src/index.mjs` gọi cùng các hành động như giao diện và in JSON ra stdout. Nếu một server Freecord đang chạy ở loopback, CLI tự dùng API của server đó (an toàn với hồ sơ đang mở). Nếu không có server, CLI nối trực tiếp peer Freenet bằng `Client` native; khi đó không được chạy chung hồ sơ với tiến trình khác.

```bash
node apps/cli/src/index.mjs --help
node apps/cli/src/index.mjs rooms
node apps/cli/src/index.mjs create "My room" --nick An
node apps/cli/src/index.mjs invite <room>
node apps/cli/src/index.mjs accept '<FC2....>' --nick Binh
node apps/cli/src/index.mjs snapshot <room>
node apps/cli/src/index.mjs send <room> "hello" --channel general
node apps/cli/src/index.mjs send <room> "reply" --reply <message-id>
node apps/cli/src/index.mjs react <room> <message-id> 🔥
node apps/cli/src/index.mjs vote <room> <message-id> 0
node apps/cli/src/index.mjs dm <room> <target-key> "private"
node apps/cli/src/index.mjs call snapshot '{"room":"<room>"}'
```

Chọn server cụ thể bằng `--server http://127.0.0.1:8790` (lab dùng 8790 cho Kai và 8791 cho Mira), hoặc ép nối trực tiếp bằng `--native`. Biến môi trường: `FREECORD_URL`/`PORT` cho server, `FREECORD_HOME` (mặc định `~/.freecord/v2`) và `FREENET_PORT` (mặc định 7509) cho native. Mã mời `FC2.` và receipt `FCA2.` chỉ in ra khi bạn yêu cầu tạo/áp dụng; đừng ghi chúng vào log công khai.

## Danh tính, lưu trữ và giới hạn

- Một cộng đồng là một chuỗi contract Freecord theo owner key. Kênh là cách nhóm nội dung trong phòng; quyền đọc/ghi được contract thực thi theo scope. Muốn tách quyền đọc, tạo cộng đồng riêng và chỉ mời đúng người.
- Khóa xác minh đầy đủ quyết định chủ phòng/deputy/ban và quyền theo scope. Thành viên có khóa riêng theo phòng; mã mời chứa voucher + grant của owner, không chứa khóa riêng thành viên. Mỗi lần `accept` sinh seed mới nên cùng một mã mời không tạo trùng danh tính. Vai trò giao diện, chặn cục bộ và bộ lọc từ vẫn có phần chỉ client áp dụng.
- Đính kèm mới dùng **FreeMedia v1**: ảnh tối đa 20 MiB (được mã hóa lại WebP, tạo thumbnail ≤ 512 px, bỏ EXIF), tệp thường tối đa 100 MiB; nội dung lưu thành các object contract bất biến riêng, tin nhắn chỉ mang tham chiếu nhỏ. Community private và DM trong cộng đồng mã hóa object bằng AES-256-GCM; descriptor/khóa nằm trong row đã mã hóa của phòng/DM. Community public chia sẻ tệp công khai. DM trang Home toàn cục vẫn chỉ văn bản. Tệp legacy (data URL/`part`, tối đa 512 KiB–8.000 byte DM) vẫn xem/tải được.
- **Cộng đồng Public và Discover:** bật `Public community` (`openJoin`) — qua Community settings hoặc form **Make public / Edit listing** ở sidebar Discover (op owner-only `discover-info`/`discover-set`) — công bố tên, mô tả, danh mục, tag, ngôn ngữ, số thành viên ước lượng và một mã mời dùng lại `FC2.` (chứa khóa epoch hiện tại) lên contract thư mục chung `freecord-discover` (do chủ phòng ký, tối đa 512 mục, mới nhất theo `updated` thắng). Mục này công khai nên bất kỳ ai đọc được cũng có thể vào cộng đồng; chỉ bật khi đồng ý công khai nội dung và mã mời. Tắt Public (**Hide from Discover**) sẽ xoay epoch, đăng bản đóng và làm mã mời công khai cũ vô hiệu. Thư mục chưa có lọc spam, kiểm duyệt hay giới hạn tần suất; tên/mô tả do chủ phòng tự khai. `freecord-discover.wasm` là contract riêng đóng băng theo `discover.hash` trong `contracts.json`, không làm đổi `freecord.wasm` hay contract key của cộng đồng hiện có.
- Không có bảo đảm lưu trữ vĩnh viễn: shard dùng Reed–Solomon 8+2 để chịu mất tối đa 2 mảnh mỗi stripe, cache/custodian có thể pin nhưng mọi bản sao đều có thể biến mất; mất manifest/khóa là không khôi phục được. Browser hiện chỉ cache trong phiên (reload mất cache); custodian CLI tùy chọn lưu ciphertext bền trên máy của bạn (`tools/media-custodian/custodian.ts`). Giới hạn mặc định khác: 500 mục gần nhất/phòng, mỗi mục tối đa 64.000 byte.
- **Preserve channel history (opt-in):** trong **Community settings**, bật **Preserve channel history on this node (opt-in)** để lưu manifest backup cục bộ của các contract lịch sử cộng đồng và đăng ký ID của chúng với delegate nền `freecord-preserve-delegate` (cần quyền Background của node). Trạng thái bật/tắt được lưu theo identity trong scope `ext` owner-only nên giữ nguyên qua reload. Delegate định kỳ GET/SUBSCRIBE các contract này khi UI đóng; manifest backup chỉ sống trong phiên hiện tại, client kiểm tra/PUT lại contract thiếu từ backup khi gọi `preserve-refresh` (chưa tự chạy nền trong UI). Nếu node/delegate không hỗ trợ, local backup vẫn bật và UI cảnh báo. Tính năng mặc định tắt, chỉ áp dụng lịch sử cộng đồng công khai (không DM), và **không đảm bảo dữ liệu tồn tại vĩnh viễn hay được nhân bản ra nhiều node**.
- Kênh chat dùng trang v3 xác định (`v3p-*`) và FreeJournal segment (`v3j-*`); thành viên có quyền ghi tự tạo trang/segment khi owner offline. Operation chat được ghi journal trước rồi mới index vào trang; outbox local bền trong hồ sơ giữ trạng thái `pending/journaled/indexed/available/recovering/failed`. Tin text/reply trong cộng đồng hiện lạc quan ngay khi ghi outbox, còn journal/index được giao nền; pending UI chỉ ở bộ nhớ nên reload giữa chừng sẽ chờ delivery hoàn tất. Retention manifest/verify/repair chỉ là kiểm tra phía client (chưa có dịch vụ retention độc lập, chưa đảm bảo replication hay phục hồi khi mất peer; chưa có payload contract cho text >64.000 byte hay compaction journal).
- **Debug contract trong Preferences và trên giao diện chính:** bật **Debug details** để xem Community/Channels/Message storage đang dùng contract ID nào, policy version, số rows/records, layout version, epoch và giới hạn lịch sử. Khi bật, panel Debug cũng hiển thị ngay trên giao diện chính (bên phải vùng chat, tự mở khi lưu preference/reload; đóng/mở bằng nút **Bug** trên thanh tiêu đề của kênh, Home và Discover, đóng bằng nút X hoặc `Esc`) và cập nhật theo snapshot hiện tại. Header panel ghi rõ ngữ cảnh đang xem (cộng đồng · kênh, hoặc Home/Discover), build và giờ snapshot; ở Home/Discover panel hiện hướng dẫn mở cộng đồng thay vì dữ liệu cũ. Dữ liệu chỉ chiếu từ snapshot đã tải (không probe thêm contract); journal fallback hiển thị theo journal segment mới nhất đã tải.
- Cửa sổ lịch sử có thể loại tin, lượt bình chọn, thay đổi vai trò, cấu hình kênh hoặc hồ sơ; tệp FreeMedia v1 nằm ngoài row tin nhưng tham chiếu `media` vẫn mất nếu tin bị loại khỏi lịch sử hoặc manifest bị mất. Ghim không kéo dài thời gian lưu. Dùng **Export visible messages** để xuất tin cộng đồng đang đọc được, không bao gồm DM. Xuất ra JSON rõ, giữ kín tệp.
- Hồ sơ native lưu `identity-v2.json` mode 0600 trong thư mục 0700; đóng ứng dụng trước khi sao lưu thư mục hồ sơ vào nơi mã hóa. Không gửi tệp khóa cho ai. Trình duyệt giữ bản nháp, bố cục, tùy chọn trong localStorage (nợ kỹ thuật cũ; không dùng localStorage cho tính năng mới); dấu đã đọc DM toàn cục (Home) lưu owner-only trong contract `read_state` nên reload/container không có localStorage vẫn giữ. Website container chạy trong iframe sandbox không có localStorage nên khóa riêng được mã hóa và lưu trong một contract Freenet riêng; liên kết `#vault=k.<token>` chỉ dùng để mở/khôi phục vault bằng token dẫn xuất (không chứa recovery phrase hay seed), token được lưu vào delegate của node và xoá khỏi URL ngay khi mở nên reload/URL trống vẫn tự khôi phục. Danh tính mới dùng recovery phrase BIP-39 24 từ (256-bit entropy); backup `freecord-encrypted-vault` v4 mã hóa bằng Argon2id + AES-256-GCM và không chứa phrase/passphrase/khóa trong file. Có thể khôi phục bằng recovery phrase hoặc bằng file backup v4 + phrase; menu **Save encrypted identity file** tạo backup mới, backup v3 cũ tự migrate sang v4 khi mở file. Giữ recovery phrase và file backup kín như khóa riêng.
- Chỉ chạy trên máy cá nhân đáng tin cậy. Không mở cổng HTTP, cổng điều khiển Freenet ra LAN/Internet, không chạy sau reverse proxy công khai. Tiến trình cùng máy có thể truy cập API cục bộ.
- Gọi trực tiếp có thể tiết lộ IP. Cần hạ tầng TURN phù hợp nếu NAT không cho kết nối trực tiếp. Không có TURN mặc định trong chế độ peer. Lab chỉ có STUN nội bộ loopback. Máy chủ TURN và danh tính của bạn do bạn quản lý. Chưa có SFU hay bảo đảm chống mất kết nối.

## Phát triển và kiểm thử

```bash
pnpm install
pnpm run build              # build website qua turbo (KHÔNG build lại wasm)
pnpm test                   # unit test (node:test) qua turbo — không cần peer
pnpm run test:contracts     # ACL/contract qua peer cục bộ
pnpm run test:discover      # Public community + thư mục Discover qua peer cục bộ
pnpm run test:integration   # HTTP/server/bot/webhook qua peer cục bộ
pnpm run test:network       # hai peer cô lập, chậm (~2 phút)
pnpm run test:browser       # Playwright + Chromium + peer cục bộ + STUN loopback
pnpm run test:container     # website container trên peer + Chromium
pnpm run verify             # toàn bộ chuỗi trên
```

Các lệnh khác: `pnpm run dev:web` (Vite/TanStack Start dev loopback `127.0.0.1:8788`, `PORT` để đổi cổng; chạy kèm `pnpm --filter @freecord/web dev:css` để Tailwind watch), `pnpm run test:e2e discover` (luồng Discover/Public trên Chromium + peer cục bộ), `pnpm run dev:website` (xem thử `apps/web/dist-website/index.html` đã build, cổng 8789), `pnpm --filter @freecord/web build:css` (sinh `apps/web/src/tailwind.css`), `pnpm --filter @freecord/web build` (Tailwind CSS + `vite build`), `pnpm run contract:test` (`cargo test --workspace`), `pnpm run build:contract` (build wasm tường minh), `pnpm run build:web` (build container SPA rồi nội tuyến `apps/web/dist-website/index.html`, không commit), `pnpm run check:freeze` (kiểm wasm khớp `contracts.json` current), `pnpm run release:web` (publish website container, key `freecord`), `bash tools/scripts/setup-linux.sh`. Contract WASM được build với Rust ghim trong `rust-toolchain.toml` (1.101.0) và remap đường dẫn trong `tools/scripts/contract.sh` để artifact/contract ID giữ nguyên; wasm được đóng băng theo thế hệ — bản phát hành app không build lại wasm, muốn tạo thế hệ contract mới phải dùng `FREECORD_NEW_GENERATION=1 pnpm run release:contract`.

Test cần Freenet trong PATH hoặc `.bin`; nếu thiếu chạy `bash tools/scripts/setup-linux.sh` (kiểm SHA-256, không tự tải bản khác). Browser test chạy trên peer local, tự tạo và xóa thư mục tạm. Có thể đặt `CHROMIUM` thành đường dẫn trình duyệt tương thích. Không chạy test trên dữ liệu người dùng. Test mạng khởi tạo hai peer cô lập trên loopback, có thể chậm do không có bản ghi trỏ đến thế hệ hợp đồng công cộng.

Xem [bảng tính năng](docs/COVERAGE.md), [thiết kế và bot](docs/ENGINEERING.md) và [báo cáo xác minh](docs/VERIFICATION.md).
