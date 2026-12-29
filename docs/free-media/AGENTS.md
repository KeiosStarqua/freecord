# docs/free-media/ — Tài liệu FreeMedia v1

## Purpose

Hồ sơ thiết kế, rủi ro, vận hành, kiểm thử và benchmark cho giao thức đính kèm FreeMedia v1 (`@freecord/media`, contract `freecord-media-object`).

## Ownership

- `FreeMedia-Protocol-Spec-v1.md`: đặc tả protocol FreeMedia v1 (đề xuất, là hợp đồng triển khai).
- `FreeMedia-Agent-Implementation-Prompt.md`: prompt thực thi end-to-end FreeMedia cho coding agent.
- `adr-0001.md`: quyết định kiến trúc, phiên bản pin, deviation so với spec (`FreeMedia-Protocol-Spec-v1.md`).
- `IMPLEMENTATION.md`: checklist P0–P7 và T01–T30 với trạng thái PASS/PARTIAL/NOT RUN thực tế.
- `threat-model.md`, `guide.md`: phạm vi bảo vệ, giới hạn, hướng dẫn dùng/CLI/rollback.
- `test-report.md`, `benchmark.md`: lệnh đã chạy, kết quả và số đo.

## Local Contracts

- Chỉ ghi kết quả đã chạy; phần chưa chạy phải ghi NOT RUN/BLOCKED, không đổi thành PASS.
- Không hứa “E2EE”, “pinned”, “replicated” hoặc “vĩnh viễn” quá mức bằng chứng quan sát được; ghi rõ traffic metadata, mất toàn bộ bản sao, khóa mất và giới hạn trình duyệt/custodian.
- Khi đổi protocol/limits/contract wasm: cập nhật ADR, guide, allowlist `WASM_CODE_HASH_HEX`, `check:freeze` và test/fixture cùng lúc.

## Work Guidance

- Chạy `pnpm --filter @freecord/media test`, `pnpm run test:media:peer`, `pnpm run check:freeze`; đổi web thì thêm `CHROMIUM=… pnpm run test:browser`/`test:container`; đổi wasm thì `bash tools/scripts/contract.sh` qua pueue.

## Verification

- Xem `test-report.md` cho lệnh cụ thể và kết quả lần chạy gần nhất.

## Child DOX Index

Không có child doc.
