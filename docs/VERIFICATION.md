# Freecord 0.1 · Verification record

Executed on Linux x86-64 using Node 24.24.0, freenet-core 1.0.0 (7907b3fce619) and riverctl 0.2.37. The environment had loopback networking for the application processes. The binary downloads were checked against the digests in the release metadata. Neither executable is redistributed in the source archive.

| Check | Result | Evidence exercised |
| --- | --- | --- |
| JS syntax | Passed | Node syntax check of server, app modules, library, scripts and test modules |
| `npm test` | 8 passed | Full owner key, duplicate votes, active content rejection, mention-safe encoding, ambiguous short keys, role and timeout policy, same-author attachment parts and rejection of public posts claiming a DM channel |
| `npm run test:integration` | Passed | Real peer in local mode, HTTP origin and token checks, private room and invitations, two profiles, post/edit/reply/react/unreact/delete, DM purge, group invite via DM, reused invite creating distinct member identities, nickname, deputy grant and revocation, bot, rejected/accepted webhook, owner checks, River ban |
| `npm run test:network` | Passed | Two freenet-core network processes, disjoint profile/config/data directories and UDP ports, one isolated gateway and one joining peer. The second peer accepted the invite and sent a message. The first verified the original ID and replied. The second verified the parent ID |
| `npm run test:browser` | Passed | Chromium and Playwright, seeded room and two browser contexts. Escaped text, poll voting, search, `?invitation=` link, new channel, DM and reload. Also two empty profiles running first-time create and join, followed by a first message |
| `npm run test:container` | Passed | Published website in an isolated Freenet peer with Chromium and Playwright: two isolated pages, invitation link, identity vault in a Freenet contract reopened on reload without a passphrase (`#vault=k.<token>`), automatic encrypted backup with generated passphrase and copyable content shown after identity creation, legacy URL-fragment identity migrated to the contract vault, encrypted backup downloaded and restored in a fresh page without a passphrase prompt with owner access |
| Browser media | Passed under synthetic input | Real peer connections, local test STUN, remote audio track unmuted in each browser, camera frame received, soundboard and push-to-talk controls exercised, mute label and hangup. The test does not assess audio quality or verify the notes by listening |
| Browser layout and attachments | Passed | Desktop and narrow browser viewports, navigation at 390 px and a 70,000-byte file split over River messages. Sender length and receiver byte values checked |
| Setup and lab | Passed | Verified Linux downloads and versions, started the local lab, reopened stored sample profiles. Interface visually checked at 1370 × 880 and 390 × 844 |

The network test took about 2 minutes 17 seconds in this disconnected two-peer environment, including startup, multiple generation checks, room creation and shutdown. This is an entire test duration, not a latency measurement. The isolated network did not have the official contract pointer. River warned about that lookup and used its bundled generation. The lab can also show this warning.

## Boundaries

No public network posting or public deployment was performed. The tests do not establish cross-ISP connectivity, reachability through NAT, real-device microphone/camera behavior, screen capture, profile recovery, resilience to partitions, moderation of malicious clients, high-load performance or accessibility compliance. The browser test used the runtime’s Playwright 1.62.1 with a locally supplied headless Chromium 143 executable. The CI workflow uses a separate pinned Playwright download and was not executed on GitHub. The live app requires an installed and compatible Freenet peer. A passing test on the isolated peer cannot establish current compatibility with the public network.

No independent code or cryptography audit was conducted. Review COVERAGE.md before inviting real users.
