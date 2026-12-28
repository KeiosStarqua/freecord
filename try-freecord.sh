#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
if ! [[ -x .bin/freenet && -x .bin/riverctl ]]; then bash scripts/setup-linux.sh; fi
exec node scripts/lab.mjs
