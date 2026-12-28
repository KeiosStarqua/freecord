# AGENTS.md — Freecord

Freecord là client web chạy cục bộ cho cộng đồng trên River + Freenet (bản thử nghiệm 0.1, chưa tương đương Discord). Tài liệu người dùng: `README.md`. Thiết kế chi tiết và định dạng dữ liệu: `docs/ENGINEERING.md`. Bảng tính năng: `docs/COVERAGE.md`. Báo cáo đã kiểm chứng: `docs/VERIFICATION.md`.

## Ý định của repo

- **Không phụ thuộc npm khi chạy.** Chỉ dùng Node.js >= 22 built-ins, ES modules (`"type": "module"`), và trình duyệt hiện đại. Chỉ `playwright` là dev dependency cài tạm cho test trình duyệt. Không thêm dependency nếu thư viện chuẩn làm được.
- **Không có backend công cộng, không có Rust contract riêng.** Freenet peer và River contract là runtime ngoài; Freecord là adapter gọi `riverctl` và giao diện chạy trên loopback.
- **Chỉ chạy trên máy cá nhân đáng tin cậy.** HTTP bind `127.0.0.1`, kiểm tra `Host`/`Origin`/`Sec-Fetch-Site`, token `X-Freecord` cho `/api`, CSP chặt. Không mở cổng ra LAN/Internet, không thêm reverse proxy, không tạo route thực thi CLI chung hay xuất khóa ký.
- **Một cộng đồng = một River room.** Kênh chỉ là cách nhóm nội dung; mọi thành viên phòng đọc được mọi kênh. Đừng giả vờ có quyền đọc theo kênh. Muốn tách quyền đọc thì tạo phòng mã hóa riêng.
- **River quyết định tin cậy, Freecord chỉ trang trí thêm.** Khóa xác minh đầy đủ (full verifying key) quyết định chủ phòng/deputy/ban; role giao diện, timeout, chế độ chậm, bộ lọc từ chỉ có hiệu lực trong client này và client khác có thể bỏ qua. Luôn kiểm tra bằng khóa đầy đủ, không dùng member ID ngắn cho quyết định bảo mật.

## Lệnh thường dùng

```bash
bash try-freecord.sh            # lab cục bộ: tải binary (nếu thiếu) + seed + Kai/Mira
node server.mjs                 # dùng peer Freenet thật (cần riverctl, freenet)
bash scripts/setup-linux.sh     # tải freenet-core 1.0.0 + riverctl 0.2.37 đã ghim vào .bin/

npm test                        # unit test (node:test) — không cần binary
npm run test:integration        # cần freenet + riverctl (trong .bin hoặc PATH)
npm run test:network            # hai peer cô lập, chậm (~2 phút)
npm install --no-save --ignore-scripts playwright@1.55.1
npx playwright install chromium
npm run test:browser            # cần Playwright + Chromium
```

Biến môi trường chính: `PORT` (8788), `FREENET_PORT` (7509), `FREECORD_HOME` (`~/.freecord/river`), `RIVERCTL`, `FREENET`, `FREECORD_ICE` (JSON RTCIceServer), `LAB_HOME`, `LAB_PORT` (8790), `LAB_PEER_PORT` (17509), `FREECORD_BOT_HOME`, `FREECORD_BOT_INVITE`, `FREECORD_HOOK_TOKEN`, `CHROMIUM`, `TEST_PEER_PORT`.

Không chạy test trên thư mục hồ sơ người dùng thật. Test tự tạo thư mục tạm.

## Cấu trúc

| Đường dẫn | Trách nhiệm |
| --- | --- |
| `server.mjs` | HTTP loopback, token phiên, kiểm tra origin/host, route tĩnh cố định, snapshot + ETag |
| `lib/river.mjs` | Adapter có kiểu tới `riverctl` qua `execFile`, hàng đợi tuần tự theo profile, allowlist action |
| `app/model.mjs` | Chiếu message River thành trạng thái, phân quyền sự kiện của chủ phòng, poll, file, DM |
| `app/main.mjs` | Điều hướng, form, trạng thái cục bộ, chat, upload, thông báo, tìm kiếm |
| `app/view.mjs` | Hiển thị đã escape, grammar markup giới hạn, ảnh đại diện/thẻ |
| `app/voice.mjs` | WebRTC mesh, signaling, âm thanh, camera/chia sẻ màn hình |
| `lib/integrations.mjs` | Bot SDK (poll tuần tự) và webhook loopback giới hạn một kênh |
| `scripts/peer.mjs`, `lab.mjs`, `seed.mjs`, `loopback.mjs` | Peer cô lập, lab nhiều hồ sơ, dữ liệu mẫu, STUN loopback chỉ cho lab |
| `scripts/bot.mjs` | Bot riêng (profile không phải chủ phòng), lệnh `/ping`, `/rules`, `/roster` |
| `test/` | `model.test.mjs` (unit), `integration.mjs`, `network.mjs`, `browser.mjs` |

Client nạp từ `app/` qua các route tĩnh cố định (`/[\w-]+\.(mjs|css|html|svg|webp|webmanifest)`). Không có bundler; sửa file trong `app/` là thấy ngay khi reload (nhưng phải giữ CSP: không inline script, không tài nguyên ngoài).

## Bất biến quan trọng khi sửa mã

- **Record Freecord** bắt đầu bằng `~fc1:` + JSON, và `@` bị escape để River không tự chèn mention. Mọi thay đổi encoder/decoder phải giữ round-trip trong `pack`/`unpack` và phải có test (xem `test/model.test.mjs`).
- **`space` (layout snapshot)** chỉ do đúng khóa chủ phòng đăng; version cao hơn thắng, cùng version thì bản sau thắng. Không có đồng thuận khi chủ phòng sửa đồng thời. Đừng hứa hẹn tính nhất quán.
- **File** là data URL nội tuyến hoặc các record `part` phải đủ bộ và cùng khóa tác giả đầy đủ. Chỉ chấp nhận data URL ảnh an toàn (không SVG/JS/URL ngoài); mọi bản tải về là dữ liệu không tin cậy.
- **Không cho bài public giả làm DM.** Kiểm tra kênh DM bắt đầu bằng `@` phải bị từ chối ở phía model (`post` nhắm kênh DM).
- **Quyền dựa trên khóa đầy đủ.** Không dùng member ID ngắn khi mơ hồ; nếu trùng thì ẩn đường định tuyến DM thay vì đoán.
- **Giới hạn mặc định:** 500 mục gần nhất/phòng, mỗi mục <= 64.000 byte, file kênh nhiều mục tối đa 512 KiB, DM 8.000 byte. Cửa sổ lịch sử có thể làm mất cả layout nếu chủ phòng vắng lâu — đây là giới hạn đã biết, không phải bug ngẫu nhiên.
- **Snapshot poll mỗi ~1.8 giây, có ETag, nhưng mỗi lần vẫn gọi CLI nhiều lần.** Đừng kết luận về độ nhạy từ lab; mạng tùy chỉnh chậm có thể cộng nhiều giây mỗi lần gọi. Hướng nâng cấp: subscriber lâu dài + đối soát định kỳ + cache mã hóa có giới hạn.
- **`riverctl` nhận văn bản/lời mời qua đối số dòng lệnh** — có thể lộ cho tiến trình cùng máy; không chuyển sang shell, không nối chuỗi lệnh. `safeEnv()` xóa các biến khóa ký khỏi môi trường con.
- **Thư mục profile và khóa:** `process.umask(0o077)`, thư mục tạo `0o700`. Không bao giờ ghi khóa/token/invite vào git, log hay test fixture.
- **Bot/webhook:** webhook chỉ nhận POST không có `Origin` vào đúng một kênh, kiểm tra timing-safe bearer token >= 32 ký tự, giới hạn 1 request/giây. Không nhận room ID hay lệnh từ body. Bot poll tuần tự, bỏ qua lịch sử cũ, edit, echo và tin không có thành viên hiện tại; giao tin best-effort, không phải hàng đợi đảm bảo.
- **Voice:** WebRTC mesh, tối đa 6 peer từ xa mỗi browser, không SFU/TURN mặc định ngoài lab. Call record sống 90 giây, làm mới 44 giây; bên so khóa từ điển chọn offerer. Đừng thêm hứa hẹn về độ bền kết nối.
- **UI là tiếng Anh**, tài liệu người dùng (README, COVERAGE) bằng tiếng Việt. Giữ câu chữ ngắn gọn, thực tế, không phóng đại khả năng.

## Kiểm thử

- Thay đổi logic chiếu dữ liệu / phân quyền / wire format / file / DM / bot: thêm hoặc sửa test trong `test/model.test.mjs` (chạy nhanh, không cần binary) trước.
- Thay đổi HTTP/API/adapter: chạy `npm run test:integration` (cần `.bin` hoặc PATH có `freenet`, `riverctl`).
- Thay đổi peer/contract/invite/network: `npm run test:network` (chậm, hai peer cô lập; đừng bỏ qua lỗi).
- Thay đổi giao diện/luồng người dùng/voice: `npm run test:browser` với Chromium; nếu môi trường không có Playwright/Chromium, nói rõ là chưa kiểm và đừng tuyên bố đã pass.
- Nếu cần cài binary, dùng `bash scripts/setup-linux.sh` (có kiểm tra SHA-256). Không tự tải bản khác, không sửa hash để "cho chạy".
- Trước khi kết thúc: chạy ít nhất các test liên quan; cập nhật tài liệu nếu hành vi/giới hạn thay đổi.

## Cạm bẫy đã biết

- Đừng kỳ vọng lab phản ánh hiệu năng mạng thật; lab dùng một peer local + STUN loopback.
- River có thể cảnh báo `could not verify` khi không có contract pointer công cộng; lab vẫn dùng generation đi kèm. Không coi cảnh báo này là lỗi test.
- Không dùng chung `FREECORD_HOME` cho hai tiến trình đồng thời (hàng đợi chỉ trong một tiến trình).
- Không dùng cùng profile bot cho cả command bot và webhook; cần home + invite riêng.
- Test mạng/browser tốn thời gian và cổng; nếu cổng mặc định bận, đặt `TEST_PEER_PORT`/`LAB_PORT`/`LAB_PEER_PORT`.
- Docs trong `docs/VERIFICATION.md` chỉ phản ánh lần chạy trước; không sửa thành "đã pass" khi chưa chạy lại.

## Ghi chú

Sau khi thay đổi hành vi, phát hiện cạm bẫy mới hoặc giới hạn mới, cập nhật `README.md`, `docs/ENGINEERING.md` hoặc `docs/COVERAGE.md`/`docs/VERIFICATION.md` tương ứng để repo luôn phản ánh đúng thực tế (và không ghi đè kết quả kiểm chứng bằng tuyên bố chưa chạy).
