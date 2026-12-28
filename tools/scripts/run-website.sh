#!/usr/bin/env bash
# Local only. Keep the user’s normal Freenet peer and its data separate.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
export PATH="$PWD/.bin:$PATH"
if ! command -v freenet >/dev/null || ! command -v fdev >/dev/null; then
  bash tools/scripts/setup-linux.sh
fi
temp=""
port="${WEBSITE_PORT:-17519}"
base="${WEBSITE_HOME:-$HOME/.freecord/website-v2}"
if [[ "${1:-}" == --test ]]; then
  temp=$(mktemp -d)
  base="$temp/site"
fi
mkdir -p "$base"/{config,data,log}
if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
  echo "Port $port is occupied. Choose another WEBSITE_PORT." >&2
  exit 1
fi
freenet local --ws-api-address 127.0.0.1 --ws-api-port "$port" \
  --disable-auto-update --config-dir "$base/config" --data-dir "$base/data" --log-dir "$base/log" >"$base/node.log" 2>&1 &
pid=$!
cleanup(){
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  if [[ -n "${temp:-}" ]]; then rm -rf "$temp"; fi
}
trap cleanup EXIT
trap 'exit 0' INT TERM
for i in {1..100}; do
  if ! kill -0 "$pid" 2>/dev/null; then tail -20 "$base/node.log" >&2; exit 1; fi
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then break; fi
  sleep .1
done
if ! kill -0 "$pid" 2>/dev/null; then exit 1; fi
if [[ ! -s "$base/site-key-name" ]]; then
  key=freecord-$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')
  HOME="$base" XDG_CONFIG_HOME="$base/config" fdev website init "$key" >"$base/init.log"
  printf '%s\n' "$key" >"$base/site-key-name"
fi
name=$(cat "$base/site-key-name")
action=publish
if [[ -f "$base/published" ]]; then action=update; fi
HOME="$base" XDG_CONFIG_HOME="$base/config" fdev -p "$port" website "$action" ./apps/web/dist-website --key "$name" --timeout 45 2>&1 | sed "s@127[.]0[.]0[.]1:7509/@127.0.0.1:$port/@g" | tee "$base/publication.log"
touch "$base/published"
url=$(awk '/^URL: /{print $2}' "$base/publication.log")
if [[ -z "$url" ]]; then echo 'No website URL in fdev output.' >&2; exit 1; fi
if [[ "${1:-}" == --test ]]; then
  node tests/container.mjs "$url"
else
  echo 'Open the local URL above. Export your encrypted identity before closing the tab.'
  echo 'Press Ctrl+C to stop the isolated peer.'
  wait "$pid"
fi
