# docs/ — Tài liệu dự án

## Purpose

Tài liệu người dùng và kỹ thuật bằng tiếng Việt cùng giấy phép tài nguyên nhúng: thiết kế/định dạng dữ liệu, bảng tính năng, báo cáo kiểm chứng và giấy phép Lucide.

## Ownership

- `ENGINEERING.md`: kiến trúc, wire format, vận hành bot/webhook, giới hạn và vòng đời protocol (App/Protocol/Schema/Contract).
- `COVERAGE.md`: bảng đối chiếu tính năng và rủi ro trước khi mở công khai.
- `VERIFICATION.md`: kết quả kiểm chứng đã chạy kèm ngày/môi trường và ranh giới.
- `LUCIDE-LICENSE`: giấy phép icon Lucide nhúng trong `apps/web/src/icons.ts`.
- `Freecord-Dynamic-Pagination-Spec-v1.md`: đặc tả đề xuất protocol Freecord v3 / pagination v1; triển khai v3 hiện tại (wasm thế hệ mới cho page/journal policy uỷ quyền root, FreeJournal/outbox, retention manifest/verify/repair, history lazy) ghi ở `ENGINEERING.md`.
- `free-media/`: đặc tả protocol, prompt triển khai, ADR, checklist P0–P7/T01–T30, threat model, guide vận hành, test report và benchmark cho FreeMedia v1.

## Local Contracts

- `VERIFICATION.md` chỉ ghi kết quả đã thực sự chạy; không sửa thành "đã pass" khi chưa chạy lại, và ghi rõ phần chưa kiểm.
- `COVERAGE.md` mô tả giới hạn thật, không phóng đại tương đương Discord; không có tính năng thanh toán/giả lập.
- Tài liệu kỹ thuật phải khớp code/contract hiện tại (native 0.2); xóa ghi chú lỗi thời thay vì giải thích lịch sử.
- Giữ văn phong ngắn gọn, thực tế; thuật ngữ kỹ thuật giữ nguyên.

## Work Guidance

- Sau khi đổi hành vi/giới hạn: cập nhật `README.md` (root) hoặc file tương ứng ở đây; không trùng lặp nội dung giữa các file.

## Verification

Không có lệnh kiểm riêng; đọc chéo với code/test khi cập nhật.

## Child DOX Index

- `free-media/AGENTS.md` — tài liệu thiết kế/kiểm thử/vận hành FreeMedia v1
