# DOX framework

- DOX is highly performant AGENTS.md hierarchy installed here
- Agent must follow DOX instructions across any edits

## Core Contract

- AGENTS.md files are binding work contracts for their subtrees
- Work products, source materials, instructions, records, assets, and durable docs must stay understandable from the nearest applicable AGENTS.md plus every parent AGENTS.md above it

## Read Before Editing

1. Read the root AGENTS.md
2. Identify every file or folder you expect to touch
3. Walk from the repository root to each target path
4. Read every AGENTS.md found along each route
5. If a parent AGENTS.md lists a child AGENTS.md whose scope contains the path, read that child and continue from there
6. Use the nearest AGENTS.md as the local contract and parent docs for repo-wide rules
7. If docs conflict, the closer doc controls local work details, but no child doc may weaken DOX

Do not rely on memory. Re-read the applicable DOX chain in the current session before editing.

## Update After Editing

Every meaningful change requires a DOX pass before the task is done.

Update the closest owning AGENTS.md when a change affects:

- purpose, scope, ownership, or responsibilities
- durable structure, contracts, workflows, or operating rules
- required inputs, outputs, permissions, constraints, side effects, or artifacts
- user preferences about behavior, communication, process, organization, or quality
- AGENTS.md creation, deletion, move, rename, or index contents

Update parent docs when parent-level structure, ownership, workflow, or child index changes. Update child docs when parent changes alter local rules. Remove stale or contradictory text immediately. Small edits that do not change behavior or contracts may leave docs unchanged, but the DOX pass still must happen.

## Hierarchy

- Root AGENTS.md is the DOX rail: project-wide instructions, global preferences, durable workflow rules, and the top-level Child DOX Index
- Child AGENTS.md files own domain-specific instructions and their own Child DOX Index
- Each parent explains what its direct children cover and what stays owned by the parent
- The closer a doc is to the work, the more specific and practical it must be

## Child Doc Shape

- Create a child AGENTS.md when a folder becomes a durable boundary with its own purpose, rules, responsibilities, workflow, materials, or quality standards
- Work Guidance must reflect the current standards of the project or user instructions; if there are no specific standards or instructions yet, leave it empty
- Verification must reflect an existing check; if no verification framework exists yet, leave it empty and update it when one exists

Default section order:
- Purpose
- Ownership
- Local Contracts
- Work Guidance
- Verification
- Child DOX Index

## Style

- Keep docs concise, current, and operational
- Document stable contracts, not diary entries
- Put broad rules in parent docs and concrete details in child docs
- Prefer direct bullets with explicit names
- Do not duplicate rules across many files unless each scope needs a local version
- Delete stale notes instead of explaining history
- Trim obvious statements, repeated rules, misplaced detail, and warnings for risks that no longer exist

## Closeout

1. Re-check changed paths against the DOX chain
2. Update nearest owning docs and any affected parents or children
3. Refresh every affected Child DOX Index
4. Remove stale or contradictory text
5. Run existing verification when relevant
6. Report any docs intentionally left unchanged and why

## User Preferences

### Dự án Freecord

Freecord là ứng dụng cộng đồng chạy cục bộ trên Freenet (bản 0.2 native). Tài liệu: `README.md`, `docs/ENGINEERING.md`, `docs/COVERAGE.md`, `docs/VERIFICATION.md`.

- **Monorepo lai (pnpm Workspaces + Turborepo + Cargo Workspace).** `apps/` chứa ứng dụng (`web`, `cli`, `bot`, `desktop`), `packages/` chứa thư viện dùng chung (`sdk`, `transport`, `crypto`, `contract-artifacts`, `config`, `design-tokens`, `ui`, `media`), `contracts/` chứa Rust/WASM (`freecord` và các contract riêng `discover`, `registry`, `media-object`, `vault-delegate`, `preserve-delegate`), `crates/` chứa crate Rust dùng chung (`freecord-design-tokens`), `tools/` chứa dev-server/lab/scripts, `tests/` chứa test, `docs/` chứa tài liệu. Root `package.json` và `turbo.json` điều phối JS; root `Cargo.toml` điều phối Rust. Quan hệ workspace: `crypto` (keys/codec) ← `transport` (transport/native/browser) ← `sdk` (client/integrations) ← `cli`/`bot`; `apps/web/src/model.ts` export qua `@freecord/web/model`; `@freecord/contract-artifacts` xuất `dist/freecord.wasm` và `dist/freecord-discover.wasm`.
- **Desktop native bằng Rune.** `apps/desktop/` là Cargo workspace riêng (Rune ghim rev, dùng crate `freecord-design-tokens`) nói trực tiếp WebSocket API native của node Freenet (`/v1/contract/command?encodingProtocol=native`) và đọc chung `~/.freecord/v2/identity-v2.json`; không nhúng webview/CEF và không thêm Rune vào root Cargo workspace. MVP: chọn cộng đồng/kênh, đọc snapshot (guild/members/chat legacy + trang `v3p-*` + journal `v3j-*`) và gửi tin row `post` vào scope `chat`; chưa có DM/media/onboarding/Discover. Chi tiết: `apps/desktop/AGENTS.md`.
- **Quản lý JS/TS bằng pnpm (không dùng npm/npx/yarn).** `packageManager` trong root `package.json` ghim `pnpm@12.30.1`; workspace khai báo ở `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tools/*`), lockfile là `pnpm-lock.yaml` (không tạo `package-lock.json`). Dependency nội bộ luôn dùng `workspace:*`; script gọi nhau bằng `pnpm run`, chạy binary bằng `pnpm exec`; cài dependency bằng `pnpm install` (CI/khóa phiên bản: `pnpm install --frozen-lockfile`). Script cài đặt của dependency phải được duyệt trong `allowBuilds` của `pnpm-workspace.yaml` (hiện có `esbuild`, `@parcel/watcher`). Package root khai báo các workspace package mà test/script ở root import trực tiếp (`@freecord/crypto`, `@freecord/sdk`, `@freecord/web`, `@freecord/transport`, `@freecord/dev-server`).
- **Codebase dùng TypeScript.** Vui lòng dùng TS cho mọi thứ có thể — code, script, tool, test, config đều viết `.ts`/`.tsx` (không thêm `.js`/`.mjs` mới); các file `.mjs`/`.js` hiện có là phần chưa chuyển, sửa tới đâu chuyển dần sang TS tới đó.
- **Runtime Node >= 22.12, ES modules (`"type": "module"`).** Server/lab/scripts dùng Node built-ins. Client native (`packages/sdk/src/client.mjs`, `packages/transport/src/*.mjs`, `apps/web/src/vault.ts`) dùng `@freenetorg/freenet-stdlib` và `@noble/*`. Web dùng TanStack Start (React 19, TanStack Router, Vite 8, SPA mode, route tiếng TypeScript) trong `apps/web/src/` (`app/`, `routes/`, `server/`); loopback build ra `apps/web/dist` (`client` + `server/server.js`, phục vụ bởi `tools/dev-server/server.mjs`), container build ra `apps/web/dist-container` rồi `apps/web/scripts/build-website.ts` nội tuyến thành `apps/web/dist-website/index.html` một file (gitignored) (`pnpm run build:web`). Không thêm dependency nếu built-ins hoặc dependency hiện có làm được.
- **Script runtime trung tính (chuyển dần, tuần tự).** Node vẫn là runtime chính thức; không đổi hàng loạt sang Bun. Khi chạm tới một script/lệnh, chỉ sửa riêng script đó để không hard-code `node`/`bun` (dùng `process.execPath`, launcher trung tính hoặc để runtime gọi trực tiếp), rồi kiểm chứng bằng cả `node` lẫn `bun` cùng test liên quan; làm từng script/workspace một, không gộp thay đổi ngoài phạm vi. Lưu ý `bun test` mặc định timeout 5 giây (test vault Argon2id cần `--timeout 60000`).
- **Contract riêng bằng Rust/WASM.** `contracts/freecord/` (freenet-stdlib 0.8, `wasm32-unknown-unknown`) build ra `packages/contract-artifacts/dist/freecord.wasm` bằng `bash tools/scripts/contract.sh` (hoặc `pnpm run build:contract`); `pnpm run build`/`build:web` không tự build wasm; đừng sửa tay wasm. Toolchain được ghim trong `rust-toolchain.toml` (Rust 1.101.0) và `contract.sh` remap `CARGO_HOME` để artifact giữ nguyên byte-for-byte (contract ID ổn định); đổi toolchain/flag sẽ đổi hash wasm và contract key. Contract thực thi ACL theo scope, mã hóa khóa theo thành viên và chữ ký khóa đầy đủ. Vai trò giao diện, chặn cục bộ, ẩn/bộ lọc từ vẫn có phần chỉ client áp dụng mà client khác có thể bỏ qua. Thư mục Discover dùng contract riêng đóng băng `contracts/discover/` (`freecord-discover.wasm`, hash ghim ở `discover.hash` trong `contracts.json`); đây không phải thế hệ mới của `freecord.wasm` và không đổi contract key cộng đồng.
- **Discover và Public community.** Trang `/discover` (biểu tượng la bàn trên rail, mục Discover trong Home) đọc contract thư mục chung `freecord-discover`: tab danh mục, tìm kiếm, thẻ cộng đồng với Join/Open, trạng thái loading/empty/error. Chủ phòng bật **Public community** (`space.openJoin`) trong Community settings hoặc bấm **Make public** ở mục **Your communities** của sidebar Discover (mở form mô tả, danh mục `discoverCategory`, tag `discoverTags`, ngôn ngữ `discoverLanguage`; gửi qua op owner-only `discover-info`/`discover-set`, không cần rời Discover; bấm **Edit listing** để sửa hoặc **Hide from Discover** để ẩn); `Native.saveLayout` tự công bố mục đã ký kèm mã mời `FC2.` dùng lại, và `Native.join-public` đọc thư mục rồi `accept` ngay (không duyệt đơn/receipt). Tắt Public ẩn mục bằng tombstone `open:false` và tự xoay epoch để mã mời công khai cũ vô hiệu; thành viên hiện tại vẫn tiếp tục. `space.public` (plaintext), `listed`/`openRequests` (tra key + đơn) vẫn tách biệt. Thư mục chưa có chống spam/duyệt nội dung; mục công khai chứa mã mời nên ai đọc thư mục cũng vào được — chỉ bật khi đồng ý công khai.
- **Đổi wasm = thế hệ contract mới (hiếm), phải migrate và đóng băng.** Key contract là `blake3(wasmHash ‖ params)`; `params` = scope tuple `["freecord.v2", ownerKey, kind, slot]` là định danh logic ổn định, còn `wasmHash` chỉ là địa chỉ vật lý — miễn wasm đóng băng, bản phát hành app không đổi contract key. `packages/contract-artifacts/contracts.json` (schema v2) ghi `current`/`legacy[]` (hash), `protocol`/`minProtocol`/`schema` (trục phiên bản) và `publisher`/`pointer` (upgrade pointer đã ký). Pointer ký còn được đăng lên **release registry contract** (`contracts/registry`, wasm riêng, đóng băng; địa chỉ = `blake3(release.hash ‖ publisher)`) để client cũ đọc được bản mới nhất; bundle chỉ giữ pointer dự phòng. Sau khi ký: `pnpm run release:publish` (đẩy pointer lên peer, cần `FREENET_PORT`). Chỉ tạo wasm mới qua `FREECORD_NEW_GENERATION=1 pnpm run release:contract` (không ai vô tình build): (1) build wasm, chuyển hash cũ vào `legacy[]` (newest first, kèm `note`), đặt `current` = blake3 wasm mới; (2) đặt `protocol`/`minProtocol`; (3) ký pointer bằng `FREECORD_PUBLISHER_SEED=... node tools/scripts/sign-pointer.mjs`; (4) nếu đổi định dạng `Doc`/`Entry` hoặc luật làm state cũ không hợp lệ, thêm bước chuyển state trong `Transport.copyLegacy` thay vì chép nguyên; (5) chạy `pnpm run check:freeze`, `pnpm test` và `pnpm run test:migrate`; (6) chỉ publish khi các test đó xanh. `pnpm run build`/`build:web` không bao giờ build wasm. `Transport` tự sao state từ key cũ sang key mới lúc đọc (chỉ khi "not found"); client chưa nâng cấp vẫn ghi vào contract cũ nên hai bên có thể tách nhánh — giới hạn đã biết.
- **Bảo tồn lịch sử tùy chọn (opt-in, mặc định tắt).** Community settings có checkbox **Preserve channel history on this node (opt-in)**; bật thì client chụp manifest backup cục bộ (`_preserve` + `_retention`, checksum blake3/state_b64), đăng ký union contract instance id (base58) của các phòng đang bật vào delegate mới `contracts/preserve-delegate` (`freenet-stdlib =0.12.2`, manifest `Background` + wakeup `preserve = 3600`), và `preserve-refresh` verify rồi PUT lại contract thiếu từ backup (không ghi đè state mới hơn). Delegate chỉ giữ id theo từng app origin và phát tối đa 64 cặp GET+SUBSCRIBE mỗi wakeup (xoay vòng khi nhiều id), **không thể PUT** vì thiếu wasm/params; giới hạn 256 scope/app, payload 16384 byte, client cắt union còn 256 id. Không đăng ký delegate chỉ vì mở settings (tránh prompt Background trước khi opt-in). Không đảm bảo dữ liệu tồn tại vĩnh viễn hay replication nhiều node; không đụng DM/khóa; không sửa wasm/delegate cũ (`vault-delegate` giữ nguyên hash). Chi tiết: `contracts/preserve-delegate/AGENTS.md`, `packages/transport/AGENTS.md`, `apps/web/AGENTS.md`.
- **Không bao giờ dùng `localStorage` (Web Storage).** Website container chạy trong iframe sandbox không có Web Storage, và dữ liệu cục bộ trong trình duyệt không bền/không đồng bộ. Mọi trạng thái cần lưu phải đi qua native profile/contract Freenet (ví dụ dấu đã đọc DM dùng `read_state`); không thêm fallback `localStorage`/`sessionStorage`. Các chỗ dùng `localStorage` cũ trong `apps/web/src/app/controller.ts` là nợ kỹ thuật cần chuyển khi sửa tới.
- **Chỉ chạy trên máy cá nhân đáng tin cậy.** HTTP bind `127.0.0.1`, kiểm tra `Host`/`Origin`/`Sec-Fetch-Site`, token `X-Freecord` cho `/api`, CSP chặt. Không mở cổng ra LAN/Internet, không thêm reverse proxy, không tạo route thực thi CLI chung hay xuất khóa ký. Website container chỉ là shell chạy trên Freenet website, không phải backend công cộng.
- **Một cộng đồng = một chuỗi contract Freecord theo owner key.** Khóa xác minh đầy đủ quyết định chủ phòng/deputy/ban và quyền theo scope. Không dùng member ID ngắn khi mơ hồ; nếu trùng thì ẩn đường định tuyến DM thay vì đoán. Mời dùng mã `FC2.` có chữ ký; đơn xin vào dùng receipt `FCA2.`; vault xuất/nhập mã hóa `v:2`.
- **Bắt buộc dùng skill `/impeccable` cho mọi việc UX/UI.** Trước khi thiết kế, thêm, sửa, rà soát, critique hay polish bất kỳ giao diện nào, luôn nạp và làm theo skill `impeccable` (kèm `scannable-ui-design` khi cần) rồi mới viết code; không bỏ qua kể cả thay đổi UI nhỏ. Kiểm đủ state (idle, loading, success, error, disabled), accessibility, reduced motion và xác minh giao diện đã render.
- **UI là tiếng Anh**, tài liệu người dùng (README, COVERAGE) bằng tiếng Việt. Giữ câu chữ ngắn gọn, thực tế, không phóng đại khả năng. Icon mới luôn lấy từ Phosphor (https://phosphoricons.com/); bộ Lucide nhúng cũ trong `apps/web/src/icons.ts` (giấy phép `docs/LUCIDE-LICENSE`) chỉ giữ tạm và được thay dần khi sửa feature. Design system (theme, màu, typography, spacing, layout, token component) có nguồn sự thật là JSON DTCG trong `packages/design-tokens/tokens/*.json`; `pnpm --filter @freecord/design-tokens build` validate/compile rồi sinh `src/tokens.ts`, `tokens.css`, `tailwind.css` và crate Rust `crates/freecord-design-tokens/src/generated.rs` (không sửa tay, không còn bản copy trong `apps/web`). Feature UI trên web dùng Tailwind CSS v4 (nguồn `apps/web/styles/tailwind.css` chỉ import theme từ `@freecord/design-tokens/tailwind`, output commit `apps/web/src/tailwind.css` sinh bằng `pnpm --filter @freecord/web build:css`) với utility lấy trực tiếp từ token (màu, cỡ chữ, radius, shadow, breakpoint, variant `theme-light`/`theme-ink`/`dense`, `z-*`, `opacity-*`, `focus-ring`); `ui.css` nằm trong `@layer legacy` và chỉ được chuyển dần sang utility khi sửa feature, không thêm luật mới vào `ui.css`.
- **Ghi chú:** sau khi thay đổi hành vi, phát hiện cạm bẫy mới hoặc giới hạn mới, cập nhật `README.md`, `docs/ENGINEERING.md` hoặc `docs/COVERAGE.md`/`docs/VERIFICATION.md` tương ứng; không ghi đè kết quả kiểm chứng bằng tuyên bố chưa chạy.

### Commit và push

- Sau khi hoàn tất và kiểm chứng thay đổi, commit atomic rồi push lên **cả hai** remote: `origin` (GitHub) và `tangled` (cùng nhánh hiện tại). Không dừng ở một remote; nếu một remote từ chối, vẫn thử remote còn lại và báo rõ phần chưa push.
- Sau khi thay đổi web/tính năng, tự động publish cập nhật lên Freenet: `pnpm run build:web` rồi `fdev -p 7509 website update ./apps/web/dist-website --key freecord --timeout 45` (key live `freecord`, peer cục bộ cổng 7509). Báo URL/kết quả publish nếu thành công; nếu peer/key không dùng được thì báo rõ chưa publish.

### Subagent

- Luôn spawn subagent OpenCode (công cụ subagent/session gốc, không dùng `hc`) cho phần việc có thể tách rời, và dùng model DeepSeek cho subagent đó (truyền `model` dạng `providerID/modelID` của DeepSeek, tra bằng công cụ models). Agent chính chỉ điều phối, xác minh diff và tích hợp.
- Quy trình chia việc cho nhiều subagent song song:
  1. **Dựng khung trước, chia sau.** Nếu nhiều agent sẽ cùng chạm một file (ví dụ `lib.rs`), agent chính tự refactor trước để mỗi agent sở hữu đúng một file riêng (ví dụ registry `kinds/*.rs` của contract), chạy test xanh và commit khung đó, rồi mới spawn.
  2. **Mỗi subagent một worktree riêng** (`git worktree add -b <nhánh> /tmp/opencode/<tên> HEAD`) để file dở của agent này không làm hỏng build của agent khác. Mỗi agent chỉ sửa file được giao, không đụng file dùng chung, commit atomic trên nhánh của mình, không push, không đổi nhánh, và xóa `target/` của worktree khi xong.
  3. **Brief ghi ra file** trong `/tmp/opencode/briefs/` (một file `common.md` cho luật chung và một file riêng mỗi domain). Prompt spawn chỉ nói "đọc brief rồi làm đúng như vậy". Brief nêu: file được sửa, danh sách việc, luật cứng (không dependency mới, không panic trên dữ liệu không tin cậy), yêu cầu test, cách build qua pueue và định dạng báo cáo cuối.
  4. **Dùng công cụ `subagent` với agent `general`** (không dùng `session.create`: agent `general` không chạy được session). Spawn các agent độc lập trong cùng một lượt gọi, rồi kết thúc lượt, không sleep hay poll; kết quả tự trả về.
  5. **Chọn đúng provider DeepSeek.** Tra bằng công cụ models. Nếu `deepseek/...` báo `Insufficient Balance`, spawn lại cùng model qua `opencode-go/deepseek-v4-pro#high` (hoặc `opencode/deepseek-v4.1-flash-free`) với cùng brief; không đổi sang model khác DeepSeek.
  6. **Build Rust của subagent đi qua pueue group `rust`** (submit, `pueue wait`, đọc log); agent không chạy cargo trực tiếp, không build wasm, không chạy pnpm/node.
  7. **Agent chính tích hợp:** merge các nhánh, chạy lại test/clippy trên bản đã merge, build wasm, chạy test contract, đọc diff từng agent, cập nhật AGENTS.md/docs, dọn worktree (`git worktree remove`, xóa nhánh) và `target/`, rồi commit atomic và push cả `origin` lẫn `tangled`.

### Lệnh thường dùng

```bash
bash tools/scripts/try-freecord.sh   # lab cục bộ: tải binary (nếu thiếu) + seed + Kai/Mira (hoặc pnpm run lab)
node tools/dev-server/server.mjs    # dùng peer Freenet local (mặc định ws://127.0.0.1:7509; hoặc pnpm start)
node apps/cli/src/index.mjs --help  # CLI JSON cho Agent, tự dùng server loopback hoặc native (hoặc pnpm run cli --)
bash tools/scripts/setup-linux.sh   # tải freenet 1.0.0 + fdev 1.0.0 đã ghim vào .bin/

pnpm install                     # cài dependency workspace (Turborepo)
pnpm run build                   # build website (turbo) — KHÔNG build wasm
pnpm run build:contract          # build wasm tường minh (đổi contract key nếu source đổi)
pnpm run check:freeze            # kiểm wasm khớp contracts.json current + schema v2
pnpm run release:contract        # thế hệ contract mới (cần FREECORD_NEW_GENERATION=1)
just release                     # ký pointer + publish registry + website (justfile; `just` liệt kê: sign/publish-registry/publish-web/test-registry; cũng có dev/lab/build-web/deploy-web/test*/verify/push)
pnpm run release:publish         # đẩy pointer đã ký lên release registry contract (sau sign-pointer)
pnpm run test:release            # registry contract trên peer cục bộ
pnpm run release:web             # publish website container (key freecord)
pnpm run build:web               # dựng apps/web/dist-website/index.html
pnpm run dev:web                 # chạy UI loopback (tools/dev-server)
pnpm run dev:website             # xem thử website đã build (cổng 8789)
pnpm run contract:test           # cargo test --workspace
bash tools/scripts/run-website.sh   # chạy container website trên peer cô lập (--test để test; hoặc pnpm run website)

pnpm test                        # unit test (node:test) — không cần peer
pnpm run test:contracts          # ACL/contract qua peer cục bộ
pnpm run test:integration        # HTTP/server/bot/webhook qua peer cục bộ
pnpm run test:network            # hai peer cô lập, chậm (~2 phút)
pnpm run test:browser            # Playwright + Chromium + peer cục bộ + STUN loopback
pnpm run test:container          # website container trên peer + Chromium
pnpm run verify                  # toàn bộ chuỗi trên
```

Biến môi trường chính: `PORT` (8788), `FREENET_PORT` (7509), `FREECORD_HOME` (`~/.freecord/v2`), `FREENET`, `FREECORD_ICE` (JSON RTCIceServer), `LAB_HOME`, `LAB_PORT` (8790), `LAB_PEER_PORT` (17509), `WEBSITE_PORT` (17519), `WEBSITE_HOME`, `FREECORD_BOT_HOME`, `FREECORD_BOT_INVITE`, `FREECORD_BOT_NAME`, `FREECORD_HOOK_TOKEN`, `CHROMIUM`, `TEST_PEER_PORT`.

Không chạy test trên thư mục hồ sơ người dùng thật. Test tự tạo thư mục tạm. Client serialize call qua hàng đợi trong một tiến trình; không dùng chung thư mục hồ sơ cho hai tiến trình đồng thời. Không dùng cùng profile bot cho cả command bot và webhook. Test mạng/browser tốn thời gian và cổng; nếu cổng mặc định bận, đặt `TEST_PEER_PORT`/`LAB_PORT`/`LAB_PEER_PORT`/`WEBSITE_PORT`.

### Bất biến bảo mật và wire format

- Mọi thay đổi logic chiếu dữ liệu / phân quyền / wire format / file / DM / bot phải giữ test trong `tests/model.test.ts` và `tests/contract.ts` (về hành vi ACL phía contract).
- **Record/space:** object Freecord là JSON có `k`; `space` (layout snapshot) chỉ chủ phòng đăng được, version cao hơn thắng, không có đồng thuận khi chủ phòng sửa đồng thời. `apps/web/src/model.ts` (export `@freecord/web/model`) là điểm chiếu trạng thái dùng chung cho server và contract binding.
- **File:** tệp mới dùng FreeMedia v1 (`post.media` reference < 4 KiB, object contract bất biến `freecord-media-object.wasm` blake3 `0ec077…6f7b`); ảnh ≤ 20 MiB (WebP re-encode + thumbnail), tệp ≤ 100 MiB; private/DM dùng AES-256-GCM + HKDF, descriptor/DEK nằm trong row đã mã hóa, không plaintext/part mới. Legacy data URL ảnh/audio/octet-stream (không SVG/JS/URL ngoài, URL < 710000 ký tự) và `part` tối đa 16 mảnh cùng khóa tác giả vẫn đọc được. Mọi bản tải về là dữ liệu không tin cậy. Xem `docs/free-media/` cho giới hạn thật (browser store theo phiên, chưa audit độc lập, DM Home toàn cục vẫn text-only).
- **Không cho bài public giả làm DM.** Kiểm tra kênh DM phải bị từ chối ở phía model/contract.
- **Giới hạn mặc định:** 500 mục gần nhất/phòng (cấu hình 50–1000), mỗi mục <= 64.000 byte (1000–64000); legacy file kênh tối đa 512 KiB/DM 8.000 byte, tệp FreeMedia v1 ≤ 100 MiB (ảnh ≤ 20 MiB); channel có thể thêm `pages` (tối đa 16) để mở rộng lịch sử. Cửa sổ lịch sử vẫn có thể làm mất layout nếu chủ phòng vắng lâu — giới hạn đã biết. Thế hệ wasm v3 bổ sung trang xác định `v3p-<page>-<channel>` và journal segment `v3j-<segment>-<channel>`: policy owner ký trên chat root để mọi member có quyền ghi tự tạo trang/segment khi owner offline; entry v3 ký theo domain operation gắn kênh; outbox local bền giữ trạng thái giao nhận; client verify head hint và freshness policy. Chưa có payload contract cho text >64 KB, retention service độc lập thật, compaction journal hay IndexedDB outbox trong website container.
- **Snapshot poll ~1.8 giây, có ETag**, cache contract 45 giây và đợi thay đổi; đừng kết luận độ nhạy từ lab (một peer local + STUN loopback).
- **Khóa và vault:** khóa/token/invite không bao giờ vào git, log hay test fixture. `process.umask(0o077)`, thư mục hồ sơ `0o700`, file ghi `0o600`; vault dùng PBKDF2 600.000 + AES-GCM v2.
- **Bot/webhook:** webhook chỉ nhận POST không có `Origin` vào đúng một kênh, so token timing-safe >= 32 ký tự, giới hạn 1 request/giây. Không nhận room ID hay lệnh từ body. Bot poll tuần tự, bỏ qua lịch sử cũ, edit/echo và tin không có thành viên hiện tại; giao tin best-effort, không phải hàng đợi đảm bảo.
- **Voice:** WebRTC mesh, tối đa 6 peer từ xa mỗi browser, không SFU/TURN mặc định ngoài lab. Call record sống 90 giây, làm mới 44 giây; bên so khóa từ điển chọn offerer. Đừng thêm hứa hẹn về độ bền kết nối.
- **Client nạp tài nguyên từ `apps/web/` qua route tĩnh cố định** (`/[A-Za-z0-9_-]+\.(mjs|css|html|svg|webp|webmanifest)`; `.mjs`/`.css` ánh xạ vào `src/`, `.svg`/`.webmanifest` vào `public/`); không inline script, không tài nguyên ngoài trong CSP.

### Kiểm thử

- Thay đổi logic chiếu dữ liệu / phân quyền / wire format / file / DM / bot: thêm hoặc sửa test trong `tests/model.test.ts` (và `tests/contract.ts` cho ACL contract) trước.
- Thay đổi HTTP/API/adapter: chạy `pnpm run test:integration` (cần `.bin` hoặc PATH có `freenet`).
- Thay đổi contract/wasm: `pnpm run build:contract` rồi `pnpm run test:contracts`, thêm `pnpm run check:freeze`.
- Thay đổi peer/invite/network: `pnpm run test:network` (chậm, hai peer cô lập; đừng bỏ qua lỗi).
- Thay đổi giao diện/luồng người dùng/voice: `pnpm run test:browser` với playwright + Chromium; thay đổi website container: `pnpm run test:container`. Nếu môi trường không có Playwright/Chromium, nói rõ là chưa kiểm và đừng tuyên bố đã pass.
- Nếu cần cài binary, dùng `bash tools/scripts/setup-linux.sh` (kiểm tra SHA-256). Không tự tải bản khác, không sửa hash để "cho chạy".
- Trước khi kết thúc: chạy ít nhất các test liên quan; cập nhật tài liệu nếu hành vi/giới hạn thay đổi.
- Cạm bẫy đã biết: đừng kỳ vọng lab phản ánh hiệu năng mạng thật; River/freenet có thể cảnh báo `could not verify` khi thiếu contract pointer công khai — không coi là lỗi test; `docs/VERIFICATION.md` chỉ phản ánh lần chạy trước, không sửa thành "đã pass" khi chưa chạy lại.

### Architecture Principles

Code follows **Clean Architecture**: dependencies point inward (entities → use cases → adapters → frameworks). Business rules never depend on UI, DB, or framework details.

#### SOLID

- **S**: One reason to change per module
- **O**: Extend behavior with new types, not edits to stable code
- **L**: Subtypes must honor base contracts
- **I**: Small, role-specific interfaces
- **D**: Inner layers depend on abstractions, not concrete frameworks

#### Frontend: feature layer

Organize by feature under `features/<name>/` (components, hooks, api, types). Features may import `shared/`; `shared/` never imports features. Export only the public surface via `index.ts`.

#### Deep modules

Prefer modules with **simple interfaces and substantial hidden complexity**. Avoid shallow pass-through wrappers. Split only when a module hides real complexity — not to hit arbitrary file-size limits.

#### Design patterns

Use GoF patterns when they match a recurring problem — not for decoration. Catalog: https://refactoring.guru/design-patterns/catalog

#### UI design: Apple HIG

Always load and follow the `impeccable` skill for any UX/UI work (designing, building, reviewing, critiquing, or polishing interfaces).

Design every UI against the [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) and its eight [design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles): Purpose, Agency, Responsibility, Familiarity, Flexibility, Simplicity, Craft, Delight. Get people straight to the task, make actions reversible, give clear feedback, explain every permission and data use, keep visuals and interactions consistent, and treat accessibility as a requirement from the start. Before building or reviewing a screen, read the matching [Foundations](https://developer.apple.com/design/human-interface-guidelines/foundations), [Patterns](https://developer.apple.com/design/human-interface-guidelines/patterns), and [Components](https://developer.apple.com/design/human-interface-guidelines/components) pages and follow their best practices. On Apple platforms, also follow each page's platform considerations and prefer system components. On other platforms, do not copy Apple-only conventions that conflict with the host platform. Icons stay on Phosphor (below).

#### UI icons

Use [Phosphor Icons](https://phosphoricons.com/) (source: https://github.com/phosphor-icons/homepage#phosphor-icons) for every icon in the UI. Pick the official package for the stack (React: `@phosphor-icons/react`, Vue: `@phosphor-icons/vue`, web: `@phosphor-icons/web`, or the matching port). Do not mix in another icon set.

## Child DOX Index

- `apps/web/AGENTS.md` — UI loopback, model chiếu dữ liệu, view, voice và vault
- `apps/web/src/features/discover/AGENTS.md` — trang Discover, tab danh mục/tìm kiếm và thẻ cộng đồng Public
- `apps/web/src/features/about/AGENTS.md` — trang About Freecord (`/about`), build number + Copy và peer/community details
- `apps/web/src/features/home/AGENTS.md` — Home toàn cục (Friends, DM list, conversation)
- `apps/desktop/AGENTS.md` — desktop Rune native: Freenet WebSocket, crypto port, view/state
- `packages/crypto/AGENTS.md` — khóa, chữ ký, mã hóa và codec dùng chung
- `packages/contract-artifacts/AGENTS.md` — registry hợp đồng schema v2 và artifact WASM
- `packages/transport/AGENTS.md` — binding native, transport Freenet và browser bootstrap
- `packages/design-tokens/AGENTS.md` — design system DTCG, compiler và codegen TS/CSS/Tailwind/Rust
- `crates/freecord-design-tokens/AGENTS.md` — crate Rust design tokens sinh từ DTCG cho native client
- `packages/ui/AGENTS.md` — component React dùng lại (shadcn/ui + Arc) lấy theme từ design tokens
- `packages/sdk/AGENTS.md` — adapter client và tích hợp bot/webhook
- `packages/media/AGENTS.md` — thư viện FreeMedia v1 (CBOR/RS/AES-GCM, object contract, upload/download/repair/custodian logic)
- `tools/media-custodian/AGENTS.md` — CLI custodian FreeMedia tùy chọn
- `docs/free-media/AGENTS.md` — ADR, checklist, threat model, guide, test report và benchmark FreeMedia v1
- `contracts/freecord/AGENTS.md` — contract Rust/WASM (ACL, mã hóa, chữ ký)
- `contracts/discover/AGENTS.md` — contract thư mục Discover dùng chung (mục owner ký, merge, tombstone)
- `contracts/registry/AGENTS.md` — release registry contract (bản ghi phát hành do publisher ký, client cũ tự phát hiện bản mới)
- `contracts/vault-delegate/AGENTS.md` — delegate lưu token vault theo contract website (tự mở lại identity khi vào URL trống)
- `contracts/preserve-delegate/AGENTS.md` — delegate nền tùy chọn giữ contract id lịch sử (GET/SUBSCRIBE theo wakeup)
- `tools/AGENTS.md` — dev-server, lab, peer cô lập, seed, loopback STUN, build website, scripts cài binary
- `tests/AGENTS.md` — unit, contract, integration, network, browser và container test
- `docs/AGENTS.md` — tài liệu thiết kế, coverage, verification và giấy phép nhúng

Root owns `package.json`, `turbo.json`, `Cargo.toml`, `Cargo.lock`, `.github/workflows/checks.yml` và `README.md`; root vẫn theo toàn bộ luật ở trên.
