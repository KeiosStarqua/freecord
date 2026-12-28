#!/usr/bin/env bash
# Install pinned test tools locally. No sudo, service registration, or system changes.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -sm) == "Linux x86_64" ]] || { echo 'Use the platform instructions in README.md.' >&2; exit 1; }
node -e 'if (parseInt(process.versions.node) < 22) process.exit(1)' || { echo "Install Node.js 22 or newer." >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p .bin
fetch_tool() {
  local name="$1" url="$2" hash="$3"
  curl -fLSs --retry 3 --proto '=https' --proto-redir '=https' "$url" -o "$work/$name.tgz"
  echo "$hash  $work/$name.tgz" | sha256sum -c -
  tar -xOzf "$work/$name.tgz" "$name" > "$work/$name"
  install -m 755 "$work/$name" ".bin/$name"
  ".bin/$name" --version
}
fetch_tool riverctl https://github.com/freenet/river/releases/download/riverctl-v0.2.37/riverctl-0.2.37-x86_64-unknown-linux-gnu.tar.gz e85d52d212d175734cecc466b0004b827473cc6e338c95a2afcf659753a6a888
fetch_tool freenet https://github.com/freenet/freenet-core/releases/download/v1.0.0/freenet-x86_64-unknown-linux-musl.tar.gz c4b7d1bda2b5fc06fc01bbea9a247c70bbf64b13c7ea44df81d557377077affc
