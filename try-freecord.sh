#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! [[ -x .bin/freenet ]] && ! command -v freenet >/dev/null; then bash scripts/setup-linux.sh; fi
if [[ ! -d node_modules/@freenetorg/freenet-stdlib ]]; then npm ci --omit=dev --no-audit --no-fund; fi
exec node scripts/lab.mjs
