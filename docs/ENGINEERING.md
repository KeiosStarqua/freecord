# Freecord engineering notes

## Components

| Path | Responsibility |
| --- | --- |
| `server.mjs` | HTTP app, session token, origin and host checks, fixed static route patterns and conditional snapshots |
| `lib/river.mjs` | Typed adapter to riverctl through execFile, using a serialized queue for each profile |
| `app/model.mjs` | River message projection, authorization checks for owner events, polls, channel membership views, files and DM mapping |
| `app/main.mjs` | Navigation, forms, local state, chat, upload, notifications, role controls and search |
| `app/view.mjs` | Escaped display, limited markup grammar, profile art and cards |
| `app/voice.mjs` | Membership announcements, signaling, peer connections, audio mixing, screen or camera track replacement |
| `lib/integrations.mjs` | Small Bot SDK and a loopback incoming hook scoped to a single channel |
| `scripts/cli.mjs` | Agent-facing JSON CLI: prefers the running loopback server API, or uses `Client` directly with `--native` when no server is listening |
| `scripts/peer.mjs`, `scripts/lab.mjs`, `scripts/seed.mjs` | Temporary or persistent isolated local peer, multiple independent profiles, sample content |
| `scripts/loopback.mjs` | Lab-only STUN binding responder. It listens solely on IPv4 loopback |
| `scripts/landscape.mjs` | Regenerates the original vector sample illustration |
| `test/` | Projection tests, HTTP-to-contract tests, two-process network test and Playwright user journeys |

The implementation uses Node built-ins and standards-based browser modules. No dependency install is required to run the client. The upstream Freenet peer and River contract are external runtimes. Freecord does not include a separate Rust contract, publish a hosted web container, or fork upstream binaries.

## Transport

The browser loads the loopback-only frontend, requests `GET /session` and posts JSON with `X-Freecord` to `/api`. The browser may submit only the action names in the adapter. No generic CLI execution or signing-key export route is exposed. `scripts/cli.mjs` automates those same actions without a browser: it reads `/session` on loopback and posts to `/api` when a server is running, or constructs `Client` directly for the local Freenet peer (same action names, no new privileged operations). The node adapter invokes riverctl in a dedicated config directory against `ws://127.0.0.1:7509/v1/contract/command?encodingProtocol=native` by default. The Freenet peer stores and replicates the River room contract.

Snapshots combine identity, roster, config, up to 1,000 room messages and the DM list. A per-profile queue prevents concurrent local storage rewrites. The UI normally polls the selected room every 1.8 seconds, skipping overlapping refreshes. A matching ETag suppresses the response body. This still costs several CLI invocations. In a disconnected custom network, upstream contract-generation lookups can add seconds per invocation. Do not infer live responsiveness from the local lab. The path to scale here is a persistent subscriber with periodic reconciliation, batched lookups and a bounded encrypted cache.

### Creating a community

A new community publishes about two dozen contracts (one PUT each, carrying the WASM). The Freenet stdlib times every request out after 30 seconds ("Request timeout"), so sending all PUTs at once made the last ones fail on a real peer while earlier ones had already succeeded. `Native.create` now sends at most 4 at a time and retries a timed-out or disconnected PUT up to 3 times. If a scope still fails, the error reports `n of total parts are saved`, the dialog keeps the form with a `Retry` button, and retrying the same form resumes with only the missing scopes (same room key). Editing the form starts a new community. A late success of a PUT that already timed out is re-sent on retry; the lab does not reproduce slow real-network PUTs, so the real-network benefit is not measured.

## Wire format

- Each community is one River room. Its full owner verifying key identifies the community. Full author keys come from the CLI. The short member ID is for display and mapping when unambiguous. River supplies the signed identity and native reply, edit, delete and reaction operations.
- A Freecord record starts with `~fc1:` followed by a JSON object. The encoder escapes @ so River does not reinterpret the JSON when performing mention conversion. Plain River text falls back to `general`. Other River clients can see the serialized records. Mentions in protocol fields are display text.
- A `space` record is a layout snapshot. Only the exact owner key can set it. Fields include `v`, `channels`, `roles`, `assign`, `pins`, `hidden`, `timeouts`, `words`, `rules`, `name` and `emotes`. Higher versions win, with later records in the input order winning equal versions. No consensus or concurrent owner edit guarantee exists. Clients remember the latest layout locally. The owner client attempts to republish it close to eviction or if it falls out of history. A new client may miss it when the owner has been offline.
- A `post` records the channel ID, text, optional thread root, event timestamp, poll options, deadline, file and optional bundled demo art. `vote` has a target message ID and option index. Latest visible vote per full author key wins. Votes are public to members and may expire with history.
- Files are inline data URLs or a list of River IDs for `part` records. The assembler requires a complete set with the same full author key. The final post is sent after every part succeeds. A failed upload can leave orphaned chunks. Editing a file post preserves its references. The server is not a file scanner. Treat all downloads as untrusted.
- `profile` contains a status, optional short biography and built-in avatar index. `friend` records are exchanged by DM. Private groups use newly created encrypted rooms with River invites sent by direct messages.
- A `call` record announces a channel, random session ID, optional raised hand and end state. Peers refresh their presence every 44 seconds and expire after 90 seconds. A lexicographic comparison of full keys selects the offerer. A DM carries a targeted `rtc` record with both session IDs, both key references, SDP type and description. The client waits for ICE gathering before sending. The answering side reuses remote transceivers for audio and video. Only participants who explicitly join start a peer connection. The implementation initiates calls for at most six remote participants per browser, with no SFU. Session records, private signaling and ICE metadata have retention implications. No anonymity guarantee is made.

## Running a dedicated bot

From the source root, use a separate, invited, non-owner profile. A new invite is needed only once. Avoid storing an invite in shell history.

```bash
read -rs -p 'River invite: ' FREECORD_BOT_INVITE
echo
FREECORD_BOT_INVITE="$FREECORD_BOT_INVITE" node scripts/bot.mjs
unset FREECORD_BOT_INVITE
```

Copy the full owner key from Peer details or the bot’s join output. Set `ROOM` to this key. The default bot command polls for new `/ping`, `/rules` and `/roster` messages.

```bash
node scripts/bot.mjs "$ROOM"
```

The Bot class accepts an async handler returning text. It ignores prior history at startup, edits, bot echoes and messages without a current member key. It provides best-effort delivery. If a response fails, the next poll skips that already seen ID. Do not use this as a financial or guaranteed-delivery queue.

## Local webhook

Stop the command bot before using the same bot profile as a webhook. Use a separate home and invite if you need simultaneous processes. In one Bash shell, start with a random secret. Keep the secret private.

```bash
export FREECORD_HOOK_TOKEN="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
node scripts/bot.mjs "$ROOM" general &
hook_pid=$!
```

When the listening message appears, the following local example posts into that channel. It sends a real message to the selected community.

```bash
curl --fail-with-body http://127.0.0.1:8798/send \
  -H "Authorization: Bearer $FREECORD_HOOK_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"content":"Build complete"}'
kill "$hook_pid"
unset FREECORD_HOOK_TOKEN
```

The hook never accepts a room ID or executable command from its request body. It rejects browser origins and limits ingress to one request per second. A loopback app is only appropriate on a trusted single-user machine. Anyone with local process access can potentially read CLI arguments or obtain a local browser session. A proper multi-user deployment requires a separate security design.

## Upstream code used for integration

- [Freenet Core](https://github.com/freenet/freenet-core), including [the ping client](https://github.com/freenet/freenet-core/blob/main/apps/freenet-ping/app/src/main.rs), [node config](https://github.com/freenet/freenet-core/blob/main/crates/core/src/config.rs) and [test transport key serialization](https://github.com/freenet/freenet-core/blob/main/crates/core/src/transport/crypto.rs).
- [River](https://github.com/freenet/river), [room contract](https://github.com/freenet/river/blob/main/contracts/room-contract/src/lib.rs), [CLI](https://github.com/freenet/river/tree/main/cli/src/commands) and [CLI reference](https://github.com/freenet/river/blob/main/cli/README.md).
- Freecord includes selected [Lucide](https://lucide.dev/) icons under the terms in LUCIDE-LICENSE. Freenet and River remain separate upstream distributions with their own terms. No Discord application assets or proprietary code are included.
