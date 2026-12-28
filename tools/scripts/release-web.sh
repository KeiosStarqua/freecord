#!/usr/bin/env bash
# Publish the website container to the live `freecord` key on the local peer.
# Refuses to publish if the freeze check fails (stale or unsynced wasm).
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="$PWD/.bin:$PATH"
if ! command -v fdev >/dev/null; then bash tools/scripts/setup-linux.sh; fi

node tools/scripts/check-freeze.mjs
pnpm run build:web
fdev -p "${FREENET_PORT:-7509}" website update ./apps/web/dist-website --key freecord --timeout 45
