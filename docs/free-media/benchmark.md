# FreeMedia v1 — benchmark đo được

Chạy 2026-12-29 bằng `node tests/media/benchmark.ts` (Node 22.23.4, Linux x86-64), trên `MemoryMediaTransport` **trong bộ nhớ** (không có network/Freenet round-trip, không tính TLS/websocket). Dữ liệu tổng hợp; mỗi mức là một tiến trình riêng (20 MiB và 100 MiB chạy qua pueue `default`). Chế độ `public`; chế độ private cộng thêm AES-256-GCM trên từng data shard + manifest/thumbnail, chưa đo riêng.

| Input | Capacity | Objects | State bytes | Overhead vs gốc | Reference JSON | Prep (ms) | Upload (ms) | Download (ms) | RSS đỉnh |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 KiB | 32 KiB | 3 | 66,123 | 2.02× | 528 B | 18 | 10 | 6 | 90 MB |
| 512 KiB | 128 KiB | 7 | 787,727 | 1.50× | 528 B | 63 | 75 | 64 | 101 MB |
| 3 MiB | 512 KiB | 9 | 4,195,949 | 1.33× | 528 B | 192 | 377 | 227 | 134 MB |
| 20 MiB image | 512 KiB | 51 | 26,223,440 | 1.25× | 528 B | 1,119 | 2,315 | 1,376 | 276 MB |
| 100 MiB file | 512 KiB | 251 | 131,116,332 | 1.25× | 528 B | 7,896 | 11,812 | 8,320 | 812 MB |

Diễn giải:

- Overhead chủ yếu từ padding theo capacity + parity 8+2 (25% cho stripe đầy đủ), cộng salt 16 B/object và manifest; tệp nhỏ hơn 1 stripe có overhead cao hơn vì parity/padding (32 KiB → 1 data + 1 parity + padding salt; 32 KiB file 1 object chẵn vẫn có parity 1:1 100%).
- Reference giữ 528 byte cho mọi kích thước (public); private reference dài ~581–685 byte tùy độ dài id hội thoại/người gửi.
- So với legacy: tệp 70,000 byte cũ chiếm nhiều row `part`/data URL (> 512 KB dữ liệu River); v1 dùng **1 row** (ước tính ~1.5 KB trong test peer-native, tăng 1,487 byte raw contract state) và reference 685 B.
- Upload/download đo trên memory transport (chỉ CPU: RS/pad/copy/verify); chưa phản ánh độ trễ PUT/GET thật của Freenet, nơi mỗi object là một contract PUT/GET tuần tự và phụ thuộc peer/topology. Không hứa throughput mạng từ các số này.
- CPU/memory tăng tuyến tính theo kích thước; 100 MiB cần ~812 MB RSS trong Node do giữ cả byte gốc, shard states và cache; browser yếu hơn nên cần stream/chunk lớn hơn ở tương lai.
