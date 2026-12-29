# Freecord — Dynamic Contract Pagination & Automatic UI Discovery
**Protocol proposal:** Freecord v3 / pagination v1  
**Status:** implementation specification, not yet implemented or tested against a live Freenet network  
**Date:** 2026-12-29

## 1. Goal and compatibility boundary

Remove the application-level 16-extra-page ceiling from channel chat. A channel must grow without a fixed page-count limit, without administrators manually creating contracts, and without a centralized server. All clients must automatically discover new pages, subscribe to updates, and load historical pages on demand.

Known existing Freecord constraints supplied by the project owner:
- MAX_STATE = 6,000,000 bytes per contract.
- chat scope has at most 2,048 entries; posts, reactions and deletes share entries.
- one primary scope plus 16 additional pages.
- UI history defaults to 500 (50–1,000).
- user-facing text limit defaults to 64,000 bytes; FreeMedia handles separate large media.

These were not independently confirmed against the Freecord repository. Before implementation, inspect the actual Rust contract, JS transport, ACL, canonical encoding, WASM registry and native API. Do not equate Freecord's own limits with Freenet node limits.

Freenet operations GET, PUT, UPDATE and SUBSCRIBE are available in its client API. Verify exact SDK types, subscription semantics, error codes, maximum payloads and contract merge behavior with the pinned version. Public Freenet release notes report node hosting caps/eviction and large-contract transfer issues; a successful write or a subscription is not a permanent availability guarantee.

References:
- https://github.com/freenet/freenet-core/issues/4381 (client API context)
- https://github.com/freenet/freenet-core/releases (hosting/transfer behavior; pin version in implementation notes)

## 2. Design decisions (normative)

MUST: retain one stable logical channel identity and separate bounded state contracts. Derive page addresses deterministically from channel identity, stream kind and page number. Keep a small independently addressable ChannelHead contract; it contains a discovery hint, not a growing array of page IDs. All clients can derive the next page address without requesting an ID from the owner.

MUST: separate logical identity from the actual Freenet instance key (which depends on WASM code hash and params). Use the existing release registry and migration-aware transport where compatible. Never globally rewrite logical page IDs when WASM changes.

MUST: authorize page creation and writes through the existing signed policy/ACL. Authorized channel writers may provision the next page without the owner being online. Retain private-channel encryption, revocation behavior and signatures. No owner private key on clients other than the owner.

MUST: make network writes idempotent, robust to reordering and explicitly non-transactional across contracts. Do not assume network-wide CAS, global locks, atomic publish across two contracts or exactly-once delivery.

MUST: make page hints advisory. Do not treat a missing GET as proof that a page does not exist. Distinguish NotFound, timeout, authorization failure, invalid state and transport disconnection.

MUST: explicitly expose pending, observed, retrying, unavailable and failed states. Never promise permanent network availability or silent data-loss-free delivery merely because a node acknowledged a write.

### Scope of the first implementation

Implement chat, including existing reactions/deletes, first. Keep FreeMedia files out of chat state. Generalize the paging abstractions to files/events/votes later with their respective policies and budgets. Do not change DM/mailbox/group_dm eviction behavior in this release.

## 3. Address and schema

Define StreamId = (communityOwnerPublicKey, immutableChannelId, kind, paginationVersion). Use unambiguous canonical serialization with domain separation; IDs are bytes/strings according to the current crypto library. Do not use a display name as channel ID.

Illustrative logical params:

    ["freecord.v3", ownerKey, "channel-head", channelId, "chat", 1]
    ["freecord.v3", ownerKey, "channel-page", channelId, "chat", 1, "0"]
    ["freecord.v3", ownerKey, "channel-page", channelId, "chat", 1, "1"]

The final page number is a canonical unsigned u64 decimal string (no leading zeros). Use BigInt in JS; prohibit overflow. No fixed 17-page limit. Do not claim truly infinite storage.

Concrete key resolution:
    actualKey = transport.resolveKey(contractWasmVersion, canonicalParams)

Use the SDK's actual derivation and compare Rust/JS golden fixtures. Never implement a guessed hash formula or change the existing derivation implicitly.

### ChannelHead v1

Illustrative wire state:

    {
      "v": 1,
      "stream": "...",
      "policy": { "...": "existing signed policy reference/snapshot" },
      "tailHint": "0",
      "tailProof": { "...": "optional signed writer advertisement" }
    }

TailHint denotes the highest page reported created and observed by an authorized writer. It does NOT guarantee that earlier pages are currently reachable, that the newest page is complete, or that every node agrees. Hints should only be published after a successful fetch/validation of that page. Readers must independently validate identity and permissions. No per-message updates to Head.

Implement deterministic max merge of validated hints, tie-broken by canonical bytes of the advertisement; do not use wall-clock timestamps to choose the head. Validate authorization and epoch using the existing policy semantics. Policy updates follow separate monotonic signed rules, never tail ordering. An old epoch cannot grant new access. An ordinary page rollover must not modify the policy.

Important security limitation: an untrusted network cannot prove a page exists simply because a writer signed a hint. If authorized writers might maliciously inflate hints, use optional owner/steward-signed checkpoints for stronger trusted discovery, local gap bounds, rate limits and verification. The contract itself must not assume it can query arbitrary other contracts synchronously. Open communities need a separate abuse-control policy; this version does not solve Byzantine writer spam.

### ChatPage v1

    {
      "v": 1,
      "stream": "...",
      "page": "42",
      "policy": { "...": "signed policy snapshot/reference" },
      "entries": [ { "...": "immutable signed operation" } ]
    }

Genesis is deterministic empty page state + authenticated policy, no creator-specific random values that split its address. The stream/page must agree with contract params. Page number is an address component, not derived from timestamp. Preserve the existing owner/channel binding.

A page contains immutable post/reaction/delete operations. Delete and reaction target a logical message ID, never a physical location. Carry sufficient authorization data from the current protocol to prove valid mutation rights even when the target is on an older page. If current authorization depends on looking up another page, define a signed target proof or retain existing validated target metadata; never accept deletion solely because someone provides a target ID. Validate using data the pinned contract API actually supplies.

Entry envelope should contain version, stream ID, stable opId, author/device key, operation kind, authenticated target reference when needed, author sequence/nonce, content or authenticated payload reference, and author signature. Canonical signing domain binds operation to the stream, not the physical page. IDs are immutable and retries reuse the original signature and opId. A duplicate ID with conflicting bytes is invalid. Use per-page deduplication and per-stream UI deduplication. Replay onto another page remains possible from authorized writers; rate-limit and report abuse, do not claim global deduplication in isolated contract validators.

## 4. Bounded state and concurrent merge

Never rely only on a UI soft limit. The contract MUST validate byte limits and per-entry limits. Do not blindly retain the existing 2,048 limit with arbitrarily large entry sizes.

Recommended v3 initial profile (new protocol values, not existing Freecord defaults):
- hard state: 6,000,000 encoded bytes, unchanged.
- max encoded entry: 4,096 bytes INCLUDING all signatures, encryption and JSON/encoding overhead.
- hard entries/page: 1,024.
- soft rollover: 768 entries.
- reserve a fixed conservative budget for policy, metadata, delimiters and proof structures; prove worst-case serialized state < 6,000,000 and reject oversized metadata. For JSON, account for commas, escaping, canonicalization and base64 expansion explicitly. Test both Rust and JS serialization.
- keep up to 64,000 UTF-8 bytes of user text at the UI level. If the signed encrypted/encoded envelope exceeds 4,096 bytes, store the full content in a separate authenticated, optionally encrypted FreeMedia/blob payload and publish a compact reference; this must be verified/staged before the chat reference is sent. Reuse FreeMedia only if it supports these text payload semantics; otherwise implement and test a small payload contract. Never truncate messages automatically.

Rationale: 1,024 × 4,096 = 4,194,304 entry bytes, leaving room for bounded metadata. This profile avoids byte-based packing ambiguity in an eventually merged page. It lowers the number of inline entries per page; the number of pages is no longer fixed. Tune only with load and encoding tests.

Concurrency is the difficult part. A soft rollover leaves headroom, but two peers may both see free space then add enough operations to exceed the hard cap. Do not silently drop entries, use last-state-wins or assume GET+UPDATE is an atomic append.

Baseline merge: validate each entry, union by opId, choose the first K=1,024 according to a deterministic immutable total order (e.g. lexicographic digest of canonical signed opId; not timestamp), and sort canonically. Keep policy logic independently validated. The fixed-count top-K union operation is associative, commutative and idempotent for a fixed valid operation set. Verify this in property tests; ACL epoch semantics must not invalidate the assumption silently. The ordering is ONLY an admission tie-break, not UI message chronology. An entry that loses a concurrent merge must be retried on a later page using the same opId. Required local outbox and follow-up verification below. Adversarial ID grinding is not prevented by this admission rule.

**Tradeoff / release gate:** bounded multi-writer merge may displace an operation previously observed on a single peer. It is not finality. A disconnected sender may not repair a displaced operation until reconnecting; network-only durability is not guaranteed. The baseline must not be advertised as lossless messaging. If product requirements prohibit any loss of previously acknowledged operations, do not ship this profile as that solution; implement durable per-writer append segments/immutable operation recovery records indexed by a repairable directory (or an explicitly trusted sequencer), and test discovery of those records before acknowledging durability. No network-only cross-contract atomicity is assumed.

Do not store unbounded overflow lists in Page or Head. Persist each original signed operation locally until retry/recovery retention policy is satisfied; support encrypted export/backups. If retry fails, show failure with retry action, never remove silently.

## 5. Write and rollover algorithm

Client services: ChannelRepository, PageManager, SubscriptionManager, Outbox, HistoryStore.

Every send first creates a signed immutable logical operation and persists it in IndexedDB (encrypted as required). Next:

    send(op):
      outbox.putIfAbsent(op.id, op, status=pending)
      head = pageManager.refreshHead(stream)
      p = pageManager.chooseVerifiedTail(head)
      loop with bounded retries and exponential backoff:
        state = transport.getPage(stream, p)
        verify(state)
        if state is unavailable: retry/reconcile; do not overwrite it
        if atSoftLimit(state):
          p = await ensureNextPage(stream, p)
          continue
        transport.updatePage(p, signedOperationDelta(op))
        read back / process subscription state
        if op.id observed:
          markObserved(op.id, p)  // local/network observation, not global finality
          watch for conflicts; recheck after reconnect
          return
        if rejected by capacity or displaced:
          p = await ensureNextPage(stream, p)
          continue
        if auth/signature invalid: terminal failure with reason
      markRetryingOrFailed(op.id)

**ensureNextPage(stream, p):**
1. Compute next=p+1 and exact logical address. Enforce u64 and bounded discovery.
2. GET next. If valid, reuse. Never overwrite nonempty state.
3. If classified NotFound and this is an authorized rollover from a verified page (soft limit or confirmed capacity contention), attempt idempotent PUT of valid deterministic empty genesis. A concurrent creator must resolve to the same key.
4. Handle already-exists/conflict/timeout by GET and reconcile; no conflicting fresh page ID. Only use PUT genesis if pinned Freenet API proves it cannot erase existing merged state; otherwise use a safe create/update primitive and block release pending tests.
5. Validate GET of next before publishing Head hint. UPDATE Head with max-style authorized advertisement; retry publication independently if it fails. Preserve a local pending head-advertisement record.
6. Switch sending target, subscribe next page before removing older active subscription. Keep predecessor subscribed while draining pending operations and for bounded grace period.
7. Never delete or rewrite prior pages during rollover.

Clients may still have in-flight updates to old pages. A page is not globally sealed just because a newer one exists. Accept authorized late entries while capacity allows or retry later. If a full page's deterministic merge displaces an operation, its sender must detect and requeue the same operation, not generate a second message. A UI entry is identified by opId and must not flicker into a duplicate.

If the client crashes after PUT before Head UPDATE, a saved pending advertisement, a subscriber seeing the soft limit on p, or another writer can discover p+1 and repair Head. If Head is published but the target is temporarily unavailable, display sync/unavailability; retry, and avoid fabricating replacement data.

## 6. Automatic UI behavior

The UI must never ask a member to create a contract, copy a page key or reload to discover pages.

### Open channel / initial bootstrap

1. Resolve the logical channel identity and protocol version from authorized community metadata. Use migration adapter if legacy.
2. Start Head subscription and GET/reconcile. If subscription does not supply an initial snapshot, perform a post-registration GET; handle updates received before snapshot. Merge hints, never regress on stale response.
3. Validate Head candidate and verify target page. Bootstrap from a valid hint or trusted checkpoint; do not enumerate every page. If missing/invalid, try a bounded recent range and/or last locally verified head; show partial history if exhausted. Limit concurrent network calls.
4. Subscribe the verified tail and optional preceding page. Fetch enough preceding pages to fill up to the configured history (500 default); stop on budget, errors or genesis, not on the first missing page.
5. Normalize records into a per-stream store, deduplicate opId and reconcile local outbox. No full history refresh.

### New page discovery

Head subscription receives newer tail hint -> enqueue asynchronous discovery -> GET & validate candidate -> subscribe & reconcile snapshot -> set active write target -> merge entries -> render incrementally. Stale responses MUST NOT replace a newer verified head. Keep known valid previous pages. If candidate unavailable, don't switch blindly.

Fallback: on detecting soft-full active page, probe deterministic next; on reconnect refresh head and active pages and repair pending advertisements. While viewing channel, optional adaptive periodic head reconciliation (e.g. 30–60s when healthy; exponential backoff with jitter on errors). Avoid continuous scanning or global polling. Subscriptions update one page, not all history.

### History and scroll

- Virtualized list; fetch older pages as scroll approaches top. Cursor includes page number plus opId/order boundary, not array offset.
- Maintain scroll anchor (first visible message ID + pixel offset), append/prepend data without viewport jump.
- As page ranges can overlap due to late writes and retry, order messages deterministically by signed display timestamp with opId tie-break (or retain current chronology rules); clock times are not trusted security inputs or a total consensus order. Dedupe globally across loaded pages.
- Reaction/delete reducers are idempotent. Keep target operations that arrive before their target; apply when target loads. For old messages with newer mutations, ensure history loading queries the relevant later operation index/loaded suffix. Without such an index, a partial historical window cannot promise an authoritative reaction/delete view. Gate any claim of full historical mutation correctness on implementing that index (e.g. target-page keyed mutation stream with same ACL and bounded pagination).
- Keep a bounded subscription set: head + current tail + predecessor while transitioning + visible history pages if necessary (suggest maximum 4–6 total per active channel). Use ref-counted subscriptions/unsubscribe if supported by pinned SDK. Background channels subscribe head/notifications only within budget; other data fetched on activation.
- Cancel obsolete channel-open requests via generation token/AbortController. Do not allow channel A's delayed callback into channel B.
- Show "Syncing", "Sending…", "Retrying", "History temporarily unavailable", explicit failure; avoid falsely labeling a node-observed message globally delivered. Older unavailable pages do not mean history has ended.
- Reconnect: restore subscriptions, re-fetch head/tail; reconcile durable outbox IDs; reapply dedupe; do not clear history or reset scroll.

Illustrative JS, not SDK code:

    async function onHeadUpdate(hint, generation) {
      if (!session.isCurrent(generation)) return;
      const page = await pages.discoverVerified(hint);
      if (!session.isCurrent(generation) || !page) return;
      await subscriptions.ensure(page.key);
      if (!session.isCurrent(generation)) return;
      history.merge(page.entries); // dedup logical IDs
      await pages.reconcile(page); // close GET/SUBSCRIBE race
      session.advanceTailMonotonically(page.number);
      renderIncrementally();
    }

The implementation MUST serialize or monotonic-guard concurrent discovery tasks to avoid stale page switches. Failed candidate discovery leaves the old valid target and pending operations intact.

## 7. Data availability and privacy

- Normal UI subscribes only to active pages and Head. A page never read again may become inaccessible; a subscription is not a permanence SLA.
- Optional Freecord retention service stores verified page snapshots and required encrypted payloads off-network (multiple independent operators/locations). Maintain inventory of logical IDs and actual keys/versions, last check, checksum, availability status. Backups are encrypted at rest; preserve privacy policy and access control. Service does not need users' decryption keys for encrypted private data.
- Periodic integrity checks, bounded retries and controlled re-advertisement using verified signed state through supported Freenet operations. Never overwrite newer mutable network state with stale backup; reconcile through validated merge. A restore that cannot preserve all competing operations must be flagged and handled by repair, not labeled complete.
- No claim that periodic GET broadcasts to all nodes or guarantees durable replication.
- Keep private text/reactions/payload metadata encrypted according to existing policy. Deterministic page addresses expose channel activity/address correlation to anyone who can derive them; use an existing secret channel identifier/derivation where applicable and document metadata leakage.
- Implement payload reference integrity verification, max size, missing payload placeholder, separate retry and garbage collection policy. Do not delete blobs solely because one page currently does not reference them.

## 8. Migration and versioning

Do not change existing contract key derivation in place. Introduce explicit pagination protocol version/capability in channel metadata. Read legacy primary/page contracts using existing v2 IDs and transport. A legacy channel remains readable until migration or protocol upgrade.

Recommended migration:
1. keep legacy history as a read-only logical archive after an owner-authorized cutover;
2. publish signed pointer to new v3 Head/stream and migration boundary; legacy client minimum protocol bump or clear read-only warning to prevent divergent writes;
3. new messages go only to v3; UI combines legacy archive and v3 history using stable logical message identifiers;
4. late legacy writes during cutover are detected and handled by migration report/reconciliation; never silently claim all migrated;
5. preserve signatures and original IDs; if copying history later, import idempotently with explicit provenance and validation. Do not blindly re-sign other users' messages;
6. don't delete v2 contracts. Rollback is an application compatibility feature, not a destructive data rewrite.

If changing WASM changes actual contract keys, integrate release registry and transport lookup/migration with each logical page. Prefer registry-pinned versions; do not substitute arbitrary code hashes from untrusted head hints. Avoid eagerly copying entire channel at startup. Test access to old and new page keys on same client.

## 9. Implementation work breakdown

Paths are suggestions; use actual repository structure.
- Rust contracts: new parameter kinds, strict schema, signed genesis, ACL, bounded merge, head hint merge, delta semantics, golden fixtures, property tests.
- JS native/transport: logical key derivation, migration-aware GET/PUT/UPDATE/SUBSCRIBE adapters, classified errors and idempotent provisioning.
- JS paging service: head discovery, ensureNextPage, bounded retries, pending advertisements, history cursor, reconnection.
- JS local storage: durable signed outbox, encrypted pending payload data, verified head cache, dedup index, safe schema upgrade.
- UI: normalized store, incremental message rendering, lazy history, subscription lifecycle, delivery/error states.
- Media/payload: support compact references for long encrypted texts; integrity/recovery tests.
- Optional retention worker: snapshot inventory, backup/restore and metrics.
- Documentation: protocol version, key derivation, privacy caveats, operator guidance; update AGENTS.md invariants.

## 10. Acceptance tests (release gates)

1. Write through >17 pages; no manual intervention; user with a fresh client can see recent messages immediately and scroll older.
2. Two browsers on separate peers fill the same page concurrently: same derived next key, no duplicate genesis, no destructive PUT, no duplicate UI messages.
3. Burst exceeds hard entry limit under partition; merge state never exceeds 6,000,000 bytes, deterministic overflow is detected/retried with same IDs. Offline sender keeps recovery copy. Explicitly report any displaced message not yet repaired.
4. Merge properties: random permutations/partitions; associativity, commutativity, idempotence for fixed-policy valid entries. Validate epoch-transition behavior separately.
5. Outbox survives browser reload, crash after PUT, crash before head update, timeout after UPDATE; invalid signatures fail closed.
6. Receiver opens channel before rollover and sees new page messages automatically without reload; stale subscription updates do not regress head.
7. GET/SUBSCRIBE races, disconnect/reconnect, duplicate notifications, out-of-order notifications, missing page, false NotFound, slow transfer, malicious head jump and stale hints; bounded retry and no blank history overwrite.
8. Maximum text (64,000 UTF-8 bytes at default max), multibyte text, encrypted payload size, reference integrity, invalid huge envelope/policy; reject before contract hard-size violation.
9. Unauthorized member cannot provision valid page or append/delete/reaction without permission; policy epoch rotation/revocation behaves as current protocol, replay documented and rate-limited.
10. Reaction/delete references across pages, mutation before target, legacy target after cutover; no incorrect authoritative status for partial history.
11. Load 500 recent entries; virtual scroll older 10+ pages; stable scroll anchor; memory/subscription budget and network traffic measured.
12. Legacy 17-page channel migration, old/new WASM keys, owner offline, no loss during cutover reconciliation, outdated client cannot silently branch.
13. Multiple-node integration using real Freenet peers (not just mocks); isolate/disconnect, reconnect, measure update propagation and availability; run against pinned node/SDK.
14. Retention worker restores unavailable verified page without clobbering newer network entries; if service is not in release scope, document availability limitation.

Metrics: tail_hint_lag, discovered_page_count, page_rollovers, page_state_bytes, merge_displacement_count, pending_outbox_age, subscription_reconnects, duplicate_ops, history_fetch_latency, missing_page_count, payload_fetch_failures. Do not log private plaintext or private key material.

Definition of done: repository tests pass; multi-peer evidence recorded with exact versions; no manual page creation; no fixed 16-page limit; no silent delivery claim beyond observed state; migration/rollback and availability limitations documented. Do not claim implementation complete from a UI-only demo.

## 11. Agent implementation prompt

Implement this specification in Freecord's existing repository. First inspect AGENTS.md and actual contract/transport/ACL/release registry code; report discrepancies between this proposal and repository behavior. Preserve existing user workflows. Do not introduce a centralized coordinator as a hidden dependency. Implement in phases: protocol + property tests, transport + paging/outbox, UI discovery + history, migration, multi-peer tests. Reuse existing crypto and FreeMedia only after verifying their semantics. Keep new protocol behind a capability flag until compatibility and acceptance tests pass. Write real integration tests, including concurrent writers across independent peers. Report any unresolved core limitation instead of faking guarantees; identify exact files modified and commands/results. Gate strict no-loss requirements on the durable journal design, not merely top-K merge plus local retries. Preserve old contracts and avoid destructive migrations.
