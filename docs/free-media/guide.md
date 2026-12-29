# FreeMedia v1 — hướng dẫn sử dụng và vận hành

## Giới hạn và chế độ

| Trường hợp | Giới hạn / hành vi |
| --- | --- |
| Ảnh trong community hoặc DM | Tối đa 20 MiB gốc; ảnh raster (PNG/JPEG/WebP/GIF) được re-encode WebP, tạo thumbnail ≤ 512 px / 32 KiB; EXIF/GPS/ICC bị loại. |
| Tệp thường | Tối đa 100 MiB; giữ nguyên byte; tải về như attachment, không tự mở. |
| Chia shard | Capacity nhỏ nhất trong 32/128/512 KiB giữ ≤ 8 data shard; tối đa 200 data shard, 250 object; RS tối đa 8+2; salt 16 B mỗi shard. |
| Tin nhắn River | Một trường `media` nhỏ (~528–700 byte) trong `post`, không lưu `part`/data URL cho tệp mới. |
| DM trong cộng đồng | Tệp được mã hóa `private` (AES-256-GCM theo từng object; descriptor/DEK nằm trong row DM đã mã hóa pairwise). |
| DM toàn cục (trang Home) | Vẫn chỉ văn bản, chưa hỗ trợ đính kèm. |
| Cache/pin | API thư viện + Node `FileStore` (0600/0700) hỗ trợ job/pin/export; web hiện chỉ cache theo phiên (reload xóa cache). |
| Custodian | Tùy chọn, chạy CLI/daemon trên máy có peer Freenet riêng; quota mặc định 2 GiB, retention 30 ngày, không nhận khóa nội dung. |

## Trải nghiệm web

- Nút **Upload a file** trong menu **+** của composer: chọn tệp/ảnh; ảnh được tối ưu và tạo thumbnail; tiến độ upload hiện theo % byte object đã gửi.
- Sau khi gửi, tin hiện trong River; người nhận trong cùng community/DM thấy thumbnail (ảnh) hoặc thẻ tệp; nhấn vào để tải bản gốc đã xác minh hash/kích thước/AEAD.
- File cũ (data URL/`part`) vẫn xem/tải bình thường; sửa tin cũ giữ tham chiếu media cũ.
- Lỗi hiển thị rõ: `Manifest unavailable right now` (mất manifest), `Key unavailable` (thiếu khóa/không thể giải mã), `Cannot recover from available copies` (thiếu shard), `File unavailable right now`.
- Firewall/P2P: media objects là contract bất biến trên peer Freenet cục bộ; không có server trung tâm/CDN.

## Dòng lệnh kiểm thử nhanh

```bash
pnpm --filter @freecord/media test            # unit tests thư viện (17 test)
pnpm run test:media                            # node --test tests/media/*.test.ts
pnpm run test:media:peer                       # peer cô lập: contract PUT/GET + private channel/DM
pnpm run bench:media 3 MiB                     # benchmark trong bộ nhớ
pnpm run build:contract                        # build wasm (gồm freecord-media-object.wasm)
pnpm run check:freeze                          # artifact khớp allowlist + registry
```

Cần Chromium cho browser tests: đặt `CHROMIUM=/đường/dẫn/chromium` (Playwright cached shell có thể chưa cài).

## Custodian CLI (`tools/media-custodian/custodian.ts`)

```bash
node tools/media-custodian/custodian.ts status --dir ~/.freecord/media-custodian
node tools/media-custodian/custodian.ts offer --dir ~/.freecord/media-custodian --offer offer.json
node tools/media-custodian/custodian.ts check --dir ~/.freecord/media-custodian --port 7509
node tools/media-custodian/custodian.ts catalog-repair --dir ~/.freecord/media-custodian --catalog catalog.json --port 7509
node tools/media-custodian/custodian.ts release --dir ~/.freecord/media-custodian --id <offerId>
```

- `offer.json`: object `{v:1,id,from,createdAt,expiresAt,maxBytes,objects:[{ref,state?}],catalog?,sig}` do sender tạo bằng `signOffer(seed, body)`. `sig` là Ed25519 trên canonical JSON (khóa sort) của body. Nếu thiếu `state`, custodian cần `--port` để GET từ peer.
- `catalog` có thể tạo bằng `createCatalog(manifest)` (chỉ salt/ref/k/m, không DEK, không tên tệp). `catalog-repair` dựng lại shard thiếu từ các shard còn valid trên transport rồi PUT lại đúng key.
- `release`/`expire` xóa object không còn offer active khác dùng; receipt đã cấp vẫn lưu trong record.
- Store cục bộ tạo file mode 0600 trong thư mục 0700; không chứa khóa nội dung. Sender không nên đưa DEK vào offer/catalog.

## Quy trình phát hành / rollback

- Thay đổi contract WASM làm đổi code hash và object key. Không sửa wasm đã phát hành; khi cần thế hệ mới: thêm artifact mới, cập nhật `WASM_CODE_HASH_HEX` + allowlist (và lưu hash cũ để đọc/repair dữ liệu cũ nếu cần), chạy lại `build:contract`, `check:freeze`, `test:media*`, rồi mới phát hành.
- Rollback UI: code cũ vẫn đọc được legacy; media v1 cần bản app có `@freecord/media`. Không tự chuyển media v1 về data URL/part.
- Không hứa dữ liệu tồn tại vĩnh viễn: nếu mọi bản shard/manifest/envelope và khóa đều mất thì tệp không khôi phục được; báo lỗi rõ thay vì tạo bản thay thế giả.
