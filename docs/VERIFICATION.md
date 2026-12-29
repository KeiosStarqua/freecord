# Freecord 0.2 · Verification record

> Ghi chú: bảng dưới là lần chạy đầy đủ trước khi chuyển sang pnpm. Sau khi chuyển sang pnpm migration, đã chạy lại `pnpm install --frozen-lockfile`, `pnpm test` (16 passed) và `pnpm run build:web`; các bước `test:contracts`/`test:integration`/`test:network`/`test:browser`/`test:container` chưa chạy lại.

> Cập nhật kind contract v0.3: sau khi thêm registry `kinds/` và 32 kind mới (identity, governance, content, apps), đã chạy lại `cargo test -p freecord --locked` (45 passed), `cargo clippy -p freecord --locked -- -D warnings` (sạch cho lib), build lại wasm (SHA-256 `f19a2809e6825660c933c82fb709578317000b6824e188a3be20792a9e460ffe`; hash đổi nên mọi contract ID cũ đổi) và `pnpm run test:contracts` (passed: 18 họ contract cũ không hồi quy). Chưa có test e2e qua peer cho 32 kind mới (chỉ unit test hook), và `test:integration`/`test:network`/`test:browser`/`test:container` chưa chạy lại với wasm mới. Bảng "Contract identity" bên dưới là hash trước thay đổi này.

> Tách pipeline (long-lived protocol): `pnpm run build`/`build:web` không còn build wasm; build wasm giờ tường minh qua `pnpm run build:contract`, có `pnpm run check:freeze` kiểm `blake3(wasm) == contracts.json current` và schema v2, `release:contract`/`release:web`/`sign-pointer`. Các hàng "Monorepo migration checks" bên dưới là lần chạy trước thay đổi này, chưa chạy lại.

Executed on Linux x86-64 using Node 24.22.2, pnpm 12.30.1 (migrated from npm 11.19.1), Turborepo 2.11.17, Cargo 1.100.1 (Rust host target plus `wasm32-unknown-unknown`), freenet-core 1.0.0 and fdev 1.0.0. Rust builds used the shared pueue `rust` group; browser tests used Playwright 1.62.1 with the locally installed Chromium 157. The environment had loopback networking for application processes. Binaries are not redistributed in the source tree.

## Monorepo migration checks

| Check | Result | Evidence exercised |
| --- | --- | --- |
| `pnpm install` | Passed | pnpm workspaces linked `apps/*`, `packages/*` and `tools/*`; Turborepo installed and `pnpm-lock.yaml` generated |
| Workspace resolution | Passed | `@freecord/sdk`, `@freecord/transport`, `@freecord/web/model` import cleanly in Node; dependency graph `crypto → transport → sdk → cli/bot` has no cycle |
| `pnpm run build` | Passed | Chỉ build website qua Turbo; `packages/contract-artifacts/dist/freecord.wasm` SHA-256 không đổi (wasm không bị biên dịch lại) |
| `pnpm run check:freeze` | Passed | Sau khi build wasm thế hệ 1 (`ext`/`ext_channel` kinds) qua `tools/scripts/contract.sh` trong pueue: `blake3(wasm) == contracts.json current`, schema v2, `legacy[]` không trùng; hash cũ đã chuyển vào `legacy[]` |
| `cargo test --workspace --locked` / clippy | 56 passed, clippy sạch | Thêm test ext kind (thành viên ghi được, non-member/bad signature/bad type/reserved prefix/oversize-depth bị từ chối, rev-merge, tombstone) |
| Test resolver & registry (`node --test tests/transport-resolver.test.ts tests/contracts-registry.test.ts`) | 13 passed | Registry v1/v2, `logicalId` ổn định qua hash, pointer ký/tampered/unsigned, `compat()`, `reconcilePlan` (dedupe, tombstone không sống lại, V1→V5), reconcile idempotent + checkpoint resume |
| `pnpm run test:migrate` | Passed | Gồm ca ghi muộn vào thế hệ cũ sau khi thế hệ mới đã tồn tại được reconcile sang contract hiện tại, lần hai là no-op |
| Contract identity | Passed | Pinned Rust 1.101.0 (`rust-toolchain.toml`) plus `CARGO_HOME` path remap in `tools/scripts/contract.sh` reproduce `packages/contract-artifacts/dist/freecord.wasm` byte-for-byte (SHA-256 `51a9c3c099acfd423f6b6baa1215f7b05bd6c7d54381c4b98c151bafb7c0dfec`, unchanged from pre-migration artifact) |
| `cargo test --workspace --locked` (trước refactor) | 5 passed | Algebra/merge convergence, revocation carry, configuration retention, delta summaries and fail-closed oversized/unknown documents |
| `pnpm test` | 16 passed | 8 model tests and 4 vault tests (`@freecord/web`: BIP-39 24-word consistency, v4 Argon2id/AES-GCM hiding keys, tamper/wrong-phrase rejection, v3→v4 migration preserving public keys) and 4 `Native.create` tests (`@freecord/transport`) via Turborepo |
| `pnpm run test:contracts` | Passed | 18 contract families / 28 unique scope IDs, encrypted application and admission, WASM rejection of unsigned/tampered/replayed/forbidden writes, role key rotation, page storage, revocation and unban |
| `pnpm run test:integration` | Passed | Loopback HTTP server token/origin checks, signed invite and two profiles, CLI over server API and `--native`, layout/edit/reply/react/delete, DM purge and group invite, reused invite distinct identities, bot, webhook token checks, owner checks and ban |
| `pnpm run test:network` | Passed | Two isolated freenet-core network processes with separate data/config/UDP ports; second peer fetched the contract, accepted invite, exchanged message and verified reply ID |
| `pnpm run test:browser` | Passed | Chromium/Playwright seeded room: escaped text, poll, search, invite, channel, DM reload; real RTCPeerConnection with fake media, remote video, mute/hangup; mobile layout and 70,000-byte multipart attachment; fresh onboarding invite link |
| `pnpm run test:container` | Passed | Published `apps/web/dist-website` on isolated Freenet peer: automatic 24-word BIP-39 recovery phrase + v4 encrypted backup without embedded phrase/pass, contract vault reload (`#vault=k.<token>`), legacy fragment migration, restore from v4 file + phrase, restore from recovery phrase alone, two isolated pages and live message update |
| Dev entry points | Passed | `pnpm run dev:web` served loopback UI on port 8788; `pnpm run dev:website` served the built container page on port 8789 |
| Syntax check | Passed | `node --check` across app, package, tool and test modules |

## Boundaries

No public network posting or public deployment was performed. Tests do not establish cross-ISP connectivity, NAT traversal, real-device microphone/camera behavior, profile recovery from device loss, partition resilience, moderation of malicious clients, high-load performance or accessibility compliance. Pass on the isolated peer does not establish compatibility with the public network. No independent code or cryptography audit was conducted. Review COVERAGE.md before inviting real users.

- `pnpm run test:container` (vault delegate): Passed — 2026-12-29, Chromium playwright-1260 + peer cô lập: URL website trống tự mở lại identity qua delegate; `pnpm test` xanh, `cargo test/clippy -p freecord-vault-delegate` xanh; hash `freecord.wasm`/`freecord-registry.wasm` không đổi

- Trạng thái loading cho nút bất đồng bộ (`data-loading` + `aria-busy`, spinner CSS): Passed — 2026-12-29, `pnpm --filter @freecord/ui typecheck`, `pnpm test`, `pnpm run build:css`, `CHROMIUM=/usr/bin/google-chrome pnpm run test:e2e smoke` (có chặn `/api` để kiểm nút gửi và submit hộp thoại đang tải) và `CHROMIUM=/usr/bin/google-chrome pnpm run test:browser` đều xanh.


- **FreeMedia v1 (2026-12-29)**: Passed — `cargo test -p freecord-media-object` (6 test, pueue rust); `bash tools/scripts/contract.sh` (4 wasm; media artifact blake3 `0ec07731…6f7b`); `pnpm run check:freeze`; `pnpm test` (7 tasks, `@freecord/media` 17 test, model 10 test, vault 3 test); `pnpm run test:media:peer` (peer cô lập: binary PUT/GET hai kết nối, tamper reject, private 70 KB roundtrip; private channel 600 KB + DM 7 KB qua native, raw contract rows không lộ plaintext, đúng 1 row mới); `CHROMIUM=/home/keios/.nix-profile/bin/chromium pnpm run test:browser` (gồm FreeMedia v1 upload/download 70.000 byte); `CHROMIUM=/home/keios/.nix-profile/bin/chromium pnpm run test:container`; `pnpm run test:integration`; `pnpm run build:web`; `apps/web/node_modules/.bin/tsc -p apps/web/tsconfig.json --noEmit`. Chưa chạy: `test:network`, 3–5 peer độc lập/offline sender (T15/T16/T26), raw network capture/log audit (T30), 20 MiB/100 MiB qua Freenet thật, membership epoch/revocation tích hợp (T08), rate-limit abuse dài hạn (T27). Chi tiết: `docs/free-media/test-report.md`, `IMPLEMENTATION.md`, `benchmark.md`.

- **Attachment review UX (2026-12-29)**: Passed — `pnpm --filter @freecord/web build:css`, `pnpm --filter @freecord/web test` (15 test, gồm `format.test.ts`), `pnpm --filter @freecord/ui typecheck`, `pnpm --filter @freecord/ui test`, `pnpm --filter @freecord/web exec tsc -p tsconfig.json --noEmit`, `pnpm test` (7 task xanh), `CHROMIUM=/usr/bin/google-chrome pnpm run test:browser` (assert thêm `68 KiB` trong `#context`), `CHROMIUM=/usr/bin/google-chrome pnpm run test:e2e 20-attachment` (hiện tên + `1.5 MiB`, nút `Remove attachment`, gửi tệp kèm tin). `ContextBar` chuyển sang utility Tailwind, bỏ luật legacy `#context .row`; ảnh chụp desktop/mobile đã kiểm bằng mắt (chưa chạy lại `test:container`).
