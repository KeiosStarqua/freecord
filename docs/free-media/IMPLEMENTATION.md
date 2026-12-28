# FreeMedia v1 — checklist triển khai (P0–P7, T01–T30)

Trạng thái tính đến 2026-12-29 (HEAD trước commit tài liệu). Quy ước: **PASS** = có test/lệnh đã chạy trong repo và kết quả xanh; **PARTIAL** = làm được một phần, phần còn lại ghi rõ; **NOT RUN** = chưa chạy; **N/A** = không áp dụng với đường đã chọn.

## Phase

| Phase | Trạng thái | Bằng chứng / khoảng trống |
| --- | --- | --- |
| P0 audit + SDK/peer + ADR | PASS | `docs/free-media/adr-0001.md`, `tests/media/peer-smoke.ts` (peer cô lập: PUT/GET hai kết nối, tamper reject), phiên bản SDK/node ghi trong ADR. FreeHole chỉ đọc tài liệu công khai, không tái dùng mã. |
| P1 immutable object contract + transport | PASS | `contracts/media-object/` (6 Rust test), `packages/contract-artifacts/dist/freecord-media-object.wasm` (blake3 `0ec077…6f7b`), `packages/media/src/transport.ts`, `tools/scripts/contract.sh`, `check:freeze` đối chiếu hash. Artifact WASM thật; không có golden vector derivation riêng ngoài peer thực tế + resolver hiện có. |
| P2 public pipeline + River reference | PASS | `packages/media/src/{prepare,cbor,manifest,rs,crypto,media,reference}.ts`; `FreeMedia.prepare/upload/download/thumbnail`; web composer/reader dùng `media` field; legacy đọc vẫn giữ trong `model.ts`. Browser E2E dùng community seed private; public mode kiểm bằng unit/benchmark (không E2E browser cho public room riêng). |
| P3 private + DM | PASS (preferred path) | Dùng lớp X25519+HKDF+AES-GCM/row encryption hiện có của Freecord; unit private manifest/data/thumb/AAD, `peer-native.ts` kiểm private channel 600 KB + DM 7 KB, raw contract state không lộ plaintext/DEK; browser E2E 70 KB trong community seed (private). HPKE fallback: **N/A** (không dùng). |
| P4 durable journal/cache/pin/repair | PARTIAL | `FreeMedia` state machine, FileStore + vault sealed job, resume/commit retry, pin/unpin/clear/probe/repair/repairFromCatalog/export/import đều có test Node. **Thiếu:** browser store bền (web chỉ `MemoryStore` theo phiên), outbox sau reload trình duyệt, quota/health scheduler tự động. |
| P5 custodian runtime | PARTIAL | `packages/media/src/custodian.ts` + CLI `tools/media-custodian/custodian.ts` (offer ký, receipt, quota/TTL, check re-PUT, catalog repair, release/expire, store 0600/0700, restart test). **Thiếu:** vận chuyển offer/accept/receipt/reject/release qua contract/control plane Freenet (hiện file JSON + `--port` cho fetch); scheduler tự động nền; chưa có UI cấu hình custodian. |
| P6 hardening/E2E/benchmark/docs | PARTIAL | Unit 17 test, Rust 6 test, peer smoke 1 peer, peer-native 1 peer, browser/container pass, benchmark 5 mức tệp trong bộ nhớ, CI chưa thêm job media/peer/benchmark; hàng đợi 3+ peer độc lập, raw network capture/log audit, fuzz/DoS và benchmark qua mạng thật chưa chạy. |
| P7 final verification | PASS có giới hạn | Xem `test-report.md`: các lệnh đã chạy xanh; phần chưa chạy ghi rõ BLOCKED/NOT RUN dưới đây. |

## Mandatory test matrix

| ID | Trạng thái | Nơi kiểm / ghi chú |
| --- | --- | --- |
| T01 | PASS | `tests/media/protocol.test.ts`, `contracts/media-object` tests, `peer-smoke.ts` (PUT lặp idempotent) |
| T02 | PASS | Rust contract tests (state/params/delta sai bị từ chối), unit tamper params/ref |
| T03 | PASS | CBOR strict, HKDF so `node:crypto`, AES-GCM vector NIST, RS golden + mọi tập k shard, descriptor/ref; Rust/JS params dùng chung kiểm qua peer thật (không có cross-language CBOR vector riêng) |
| T04 | PASS (bounded) | Unit 3 MiB + 230 KB 8+2; benchmark memory 20 MiB image/100 MiB file; browser/peer thật 70 KB text; 20 MiB/100 MiB chưa truyền qua Freenet thật/browser |
| T05 | PASS (bounded) | Unit private (700 KB, state không lộ metadata/plaintext/DEK), browser E2E community seed private 70 KB, `peer-native.ts` 600 KB private channel + 7 KB DM; 20 MiB private và global Home DM chưa làm |
| T06 | PASS (bounded) | Unit kiểm raw object states; `peer-native.ts` đọc raw contract rows không thấy plaintext/DEK; không có peer thù địch độc lập đọc mạng/lưu lượng |
| T07 | PASS (bounded) | Sai key/context/epoch/AAD/tamper/offer giả bị từ chối trước dùng; chưa có device enrollment (đường preferred) |
| T08 | PARTIAL | Unit từ chối epoch/context khác; chưa test tích hợp gỡ thành viên rồi upload mới bị từ chối với khóa epoch mới |
| T09 | PASS | Context binding, bindingId, duplicate ref/slot, replay idempotent cùng job |
| T10 | PASS (bounded) | Fail giữa PUT, FileStore + vault restart bằng instance mới, commit unknown outcome `commitJob` idempotent; chưa `kill -9` tiến trình thật |
| T11 | PASS (bounded) | Unit mất 2/8+2, corrupt, dựng lại exact state/key/hash; repair re-PUT; peer thật chưa kiểm repair sau khi mất shard |
| T12 | PASS | Unit mất 3/8+2 → `INSUFFICIENT_SHARDS`; probe `UNRECOVERABLE_OBSERVED`; repair rỗng báo unrecoverable |
| T13 | PASS | Unit k=1 mất data, parity phục hồi đúng; catalog repair không key |
| T14 | PASS (unit) | Mất manifest → `MANIFEST_UNAVAILABLE`; custodian receipt/check re-PUT khôi phục; mất metadata không có backup → unrecoverable; chưa test peer thật mất manifest |
| T15 | NOT RUN | Chưa tắt node sender sau upload để recipient mới GET từ peer thứ hai; chỉ chứng minh client/instance mới đọc được từ peer còn sống |
| T16 | NOT RUN | Chưa test recipient offline lúc upload, sender offline sau đó |
| T17 | PASS (bounded) | Custodian restart, quota/expiry/release, catalog repair; chưa áp lực disk thật |
| T18 | PARTIAL | Transport đóng connection + reset queue khi timeout/abort; chưa test phản hồi FIFO đến muộn trên node thật |
| T19 | PASS (bounded) | MIME allowlist, SVG/HTML/JS, tên lỗi/control char, size/limits, CBOR sâu/oversize, backup tamper; chưa image decompression bomb thực tế |
| T20 | PARTIAL | Quota error, offline transport, lỗi thiếu artifact; chưa test IndexedDB/crypto bị chặn; CSP không nới, container E2E pass |
| T21 | PASS (unit) | Cache hit/corrupt xóa, pin/clear giữ pin, export/import ciphertext, backup tamper reject; web pin không bền qua reload |
| T22 | PASS (bounded) | Model tests legacy inline/part; browser mở lại history cũ + seed; chưa E2E ảnh legacy cụ thể sau khi thêm v1 |
| T23 | N/A | Không dùng HPKE fallback vì đường E2EE hiện có đủ cho phạm vi tích hợp; ký offer Ed25519 có test |
| T24 | PASS | Từ chối code hash lạ, version descriptor/reference sai; test unit |
| T25 | PASS | Private lặp cùng nội dung tạo mediaId/DEK/key khác; retry job dùng lại exact refs/bytes |
| T26 | NOT RUN | Chưa dựng 3 peer độc lập/topology faults; chỉ 1 peer cô lập + 2 kết nối/profile + browser/container |
| T27 | PARTIAL | Offer giả/trùng/conflict/hết hạn/quota/oversize bị từ chối; chưa có rate limiter theo thời gian cho offer/probe |
| T28 | PARTIAL | Job private trên FileStore được vault seal, thiếu vault/khóa fail closed; chưa có UI lock/logout clear preview/object URL đầy đủ |
| T29 | PARTIAL | Reference < 4 KiB kiểm bằng unit; chưa chạy community có `max_message_size=1000` thật; `fits` sẽ từ chối rõ nếu không vừa, không tạo part row |
| T30 | PARTIAL | Kiểm raw object state + raw contract rows (peer-native), browser không render lỗi; chưa raw network capture/log audit đầy đủ |
