# Agent execution prompt — Implement FreeMedia end to end in Freecord

> Copy this prompt into your coding agent with repository access. Give it the companion specification `FreeMedia-Protocol-Spec-v1.md` (attach both files or place both in repository docs). The agent must treat that specification as the implementation contract. This prompt is deliberately action-oriented: do not return only a proposal.

---

You are the senior distributed-systems / security engineer responsible for shipping **FreeMedia v1** in the existing Freecord monorepo.

Implement the complete feature, not a proof of concept. Read **FreeMedia-Protocol-Spec-v1.md** in full before changing code. The goal is to remove the dependence of NEW attachments on River's base64 multipart records and implement a genuine Freenet-native binary attachment protocol that works for public rooms, private rooms and DMs, including end-to-end privacy, survivable data availability, and recovery.

## Required behavior

- Upload/download images up to 20 MiB and allowed generic files up to 100 MiB (configurable policy and actual SDK constraints apply).
- Store binary encrypted or public shards in separate immutable Freenet contracts. River stores a small signed attachment reference or authenticated encrypted descriptor, not file bytes, data URLs, `part` rows or large manifests.
- Content commitment via exact binary contract parameters, SHA-256 verification, stable exact WASM code ID and actual native key derivation.
- Encrypt private content, manifest and thumbnail BEFORE publication; no plaintext private metadata, keys or preview bytes in public state or persistent plaintext cache. Private/DM access must use authenticated recipients and conversation/author/epoch binding. Do not rely on obscurity of contract keys.
- Verify actual existing River/Freecord E2EE. If it is sufficient, integrate it; otherwise implement the authenticated per-device HPKE fallback and membership/device/vault mechanism described in the spec. A signature alone is not encryption. New members/device keys and revocation must behave as specified. No homemade cryptography; no private plaintext fallback.
- Implement parity shards and verified erasure reconstruction, durable local staging/journal and exact idempotent retry, user-controlled cache/pin/export, repair of original keys, optional authenticated user-owned custodians capable of operation without the browser and sender being online, budgeted health checks, and honest availability evidence.
- Retain legacy readers, existing non-media behavior and current project structure where practical. Support existing iframe and standalone/native/local modes where repo supports them. No disabling sandbox or origin security to make a test pass.
- Do not require any centralized storage/server. Keep custodians optional and user-controlled; no mandatory paid service.
- Actually run the feature and tests against real pinned Freenet nodes where possible. Preserve and expose known limitations honestly: eviction, total data loss, key loss, traffic metadata, endpoint trust, inability to revoke previous plaintext, async membership freshness, no proof of physical replica placement.

## Execution rules

1. Begin by reading AGENTS.md (including nested files), package/Cargo lockfiles, scripts, existing docs, the current app/web/native transport, room/DM auth/vault and actual Freenet SDK interfaces.
2. Inspect current git status. Preserve unrelated user changes. Do not remove working features, rewrite frameworks, globally relax CSP, change installed Freenet Core or introduce an external backend without a documented, approved scope decision.
3. Verify the supplied code-path/size assumptions against current HEAD. Implement in the actual files instead of blindly following outdated paths.
4. Check upstream official docs, pinned crate/SDK versions and FreeHole prior art. Document real constraints (immutable keys derived from exact WASM/params; SDK GET FIFO unless verified otherwise; PUT acknowledgement is not a durability guarantee; hosting limits and eviction). Do not generate invented Freenet API calls.
5. Create a persistent implementation checklist in `docs/free-media/IMPLEMENTATION.md` with P0–P7 and T01–T30 mapped to concrete files, commands, and observable pass conditions. Update throughout. Keep "not run", "blocked", "failed" distinct from "pass".
6. Work autonomously through all phases. You are NOT finished after creating a plan, adding contracts, adding tests without running them, implementing mock transport, or completing public uploads. Do not return early after a single phase. Continue coding, executing tests, diagnosing failures, repairing and re-running until the release criteria actually hold or a genuine external blocker prevents progress.
7. Reuse the existing build/package/test approach; prefer Rust contract + existing JS modules. Keep dependencies minimal, pinned, locally bundled for CSP and verified licenses. Use established vetted crypto/RS libraries and canonical fixtures rather than inventing nonstandard primitives. Preserve immutable WASM artifacts/versioned code IDs for later repair.
8. Use synthetic local test data ONLY. Never publish user data or private test secrets to a public network. Do not export real credentials, overwrite user data, delete external resources, deploy production, or push remote changes without authorization. Do not log key material/plaintext private data.
9. For every security-sensitive choice, write a short ADR or threat model entry. For every deviation from spec, document rationale, interoperability/migration impact and updated tests. Never silently weaken a MUST. If an actual SDK limitation makes a gate impossible, build safe bounded functionality, disable affected insecure feature, provide reproducible blocker evidence, and continue independent work.
10. Never label implementation "E2EE", "pinned", "replicated" or "always available" unless the exact claim matches observed verified evidence and the defined privacy/availability semantics.

## Phase-by-phase execution checklist

### P0: Repository audit, runtime and protocol proof
- [ ] Locate all existing writers/readers of legacy file records and DM limits; inspect current signed message and participant/device auth formats.
- [ ] Build/run current CI or baseline checks; record pre-existing failures.
- [ ] Pin/discover node/Rust/SDK versions; test binary PUT/GET across 2 actual local nodes, mutation rejection, sender application offline and SDK response correlation.
- [ ] Write ADR and map exact files. Decide preferred verified E2EE or fallback based on raw contract/auth evidence, NOT assumptions. Check FreeHole for compatible reuse.
- [ ] Write binary wire/CBOR/RS/crypto fixtures. If runtime missing, supply reproducer, mark test blocked and continue building deterministic code.

### P1: Immutable object contracts and transport
- [ ] Implement and compile exact content-committed object contract; all allowed object kinds, strict lengths/hash/version/params, immutable transition semantics.
- [ ] Implement actual Freenet API adapter using repository SDK/native bridge; exact key derivation cross-checked; allowlist object-code hashes; verified GET, idempotent PUT, bounded timeout/reconnect handling and response-safe FIFO.
- [ ] Archive reproducible WASM artifact and hash. Validate through actual WASM contract tests and local network before using it.

### P2: Public pipeline and references
- [ ] Canonical codecs, validators, size policy, image preprocessing, thumbnail, safe renderer.
- [ ] Binary chunker, systematic erasure codec, golden vectors, manifest builder/verifier.
- [ ] Upload shard and parity objects then manifest, append single signed v1 River record; no data URLs or multipart part rows.
- [ ] Lazy thumbnail/original fetch, progress/errors, verified download including public sender auth, output hash and safe MIME/render.
- [ ] Test regular room text, legacy record reads, 3 MiB+ public image and max data limits. Handle unsupported old clients honestly.

### P3: Private rooms and DM — real privacy
- [ ] Implement AEAD key separation, per-job CSPRNG keys/media ID, nonce + AAD rules, private descriptor and encrypted manifest/data/thumb. Persist sealed exact objects before publish.
- [ ] Implement ConversationSecurityProvider, binding recipient authorization, signed full author and conversation, epoch and bindingId. If existing authenticated E2EE can securely carry descriptor, integrate; otherwise implement pinned HPKE suite, signed immutable envelope bundle and authenticated device enrollment/rotation/roster with fail-closed behavior.
- [ ] Implement secure vault/delegate/device keys, encrypted outbox and explicit backup/recovery; no plaintext persistent storage. Enforce origin/scope checks, lock/logout and preview cleanup.
- [ ] Verify membership refresh at commit, removed-member future key exclusion after verified state, wrong key, replay/fork, missing keys and no historical leakage to unauthorized new devices by default.
- [ ] Test actual private room and DM sends/receives above old limit, unauthorized raw network inspection, tampered metadata/key/ciphertext, cross-room substitution, AEAD failure, legacy regression. Keep private writer disabled until tests pass.

### P4: Persistent data availability & repair
- [ ] Build durable state machine and journal/outbox; idempotent exact job retries; safe unknown River commit outcome; quota reservation before upload.
- [ ] Cache verified ciphertext and metadata appropriately; pin/unpin, retention/expiry/clear, encrypted user backup and ciphertext export/import; resume after reload or process restart.
- [ ] Fetch normal data first, use parity after missing/fault; reconstruct exact salted shard objects and verify before decrypt or republish. Restore original contract key with original exact WASM bytes; do not re-encode into a different object and call it repair.
- [ ] Distinguish local staging, PUT ack, cached/fetched verification, independent remote readback, signed custody claim and timeouts. Implement bounded error/status paths (missing key, missing manifest, insufficient shards, quota, offline).
- [ ] Implement user-triggered repair and budgeted automatic health checking, repair after corruption, cancellation/backoff/reconnect. Test process kills in every phase, missing 1/2/3 shards, missing manifest recovery, history eviction.

### P5: Independent custodian runtime
- [ ] Implement real runnable optional CLI/daemon/native mode connected to own Freenet node. Explicit enrollment/opt-in offer, authorization, pin quota/TTL, accept/reject/receipt/release; encrypted private control metadata.
- [ ] Store verified exact opaque object bytes + original code/params persistently (no content DEK). Optional custodian-only repair catalog for ciphertext RS recovery; explicit metadata disclosure.
- [ ] Scheduler with durable queue, process restart recovery, bounded probe/repair, expiry, status and operator commands. Repair/re-PUT exact bytes through real SDK; no imaginary direct placement/pinning API.
- [ ] Integrate availability panel and custody policy controls; distinguish independent reading observed vs signed claims, local cache vs network. Test cold recipient fetch with sender node shut down, custodian restart, corruption, quota and expiry. All copies absent => report unavailable, not false success.

### P6: End-to-end hardening and integration
- [ ] Execute mandatory T01–T30 from spec, including Rust/WASM validator, JS/native and browser E2E, real local multi-peer integration (>=3 isolated data roots/nodes where feasible), malformed/DoS/CSP/privacy/roster and retry tests.
- [ ] Simulate loss deterministically, then separately prove actual node offline/fetch behavior. Label actual versus fault adapter simulation; no invented evidence of physical replication.
- [ ] Benchmark workloads/metrics specified in spec, with actual version/platform/cache state and old attachment baseline. Record measured payload overhead, River record bytes, CPU, memory and timing. No performance claims without data.
- [ ] Review crypto and origin/access boundaries, dependency supply chain, error/log leakage and quotas. Fix and re-run all applicable tests. Retain support for legacy attachments and normal chat.
- [ ] Add runnable scripts for setup, all deterministic tests, e2e/multi-peer, benchmark and optional custodian. Add CI checks and reproducible docs, migration/rollback and operational runbook.

### P7: Final verification and release
- [ ] Run full build/lint/test suite after final code changes. Execute real integration where possible; retry/fix failures.
- [ ] Check diff and working tree. Do not accidentally commit generated credentials, user files or unrelated changes.
- [ ] Update checklist and final report: actual completed phases, test IDs/commands/results, source files, exact code artifact hashes and node versions, benchmark results and open risks.
- [ ] Disable features that fail mandatory security gates. Do NOT mark project finished when private/DM or recovery/custodian remains a placeholder or untested. If blocked by missing permission/dependency/runtime, report exact failed command, reason, minimal next action and what has been completed; continue all other independent work before returning.

## Required deliverables inside the repo

1. Compiled immutable binary object contract + reproducible build + archived code hash and wire fixtures.
2. Real FreeMedia client library and transport adapter; room/DM composer+renderer integration and backward-compatible readers.
3. End-to-end privacy implementation (including identity/key-provider path, crypto and authenticated recipient distribution).
4. Persistent upload/outbox/cache/pin/recovery system, erasure coding, availability evidence and repair.
5. Runnable opt-in custodian with persistent storage/queue and authenticated controls.
6. Tests/fixtures (including multi-peer harness, fault injection, privacy adversarial checks, UI E2E), CI changes, benchmark scripts and measured reports.
7. `docs/free-media/ADR`, implementation checklist, user documentation, threat model, maintenance/custodian guide, security limitations, migration and rollback, test-report and benchmark report (use repo conventions).
8. Final concise changelog and status with evidence. For each phase: status = PASS / FAIL / BLOCKED / NOT RUN. No hand-wavy "implemented" claim.

## Minimal evidence of a successful run

Demonstrate, with synthetic files and actual test outputs:
- Two authorized private-room/DM devices send and retrieve a >512 KiB image; recipient original bytes have exact expected checksum. Raw contract readers cannot access private metadata, keys, thumbnails or content.
- A 20 MiB image goes through the new protocol without dozens of River file rows; compare actual signed record size with legacy.
- Sender node stops; cold authorized recipient retrieves from surviving network/custodian state. Record actual peer/cache provenance and do not equate with permanent availability.
- Two missing shards in a full 8+2 stripe recover exactly; republish same key and verify on another peer. Three irrecoverable missing slots with no other copy must fail honestly; restore manifest/envelope from a custodian backup.
- Kill/restart uploader after object PUT but before River commit, resume without duplicate messages or key/nonce misuse. Check old room/DM attachment renders.
- Unauthorized/removed (after verified epoch update) device fails to decrypt new media; tampered references, wrong signer, malformed oversized inputs and wrong context are rejected.
- Demonstrate custodian persists opaque exact bytes without content keys across process restart and respects quota/TTL/release.

**Do not stop at “the foundation is ready.” Complete the actual feature.** Begin now with repository inspection, produce a brief plan/checklist, and then immediately implement P0 through P7, running commands and tests as you go. Do not ask for generic confirmation between phases. Ask only if a concrete external decision or authorization is genuinely required and cannot be safely resolved from repo/spec; still complete independent work. A final answer without actual repository changes and verification evidence does not satisfy this task.

---
