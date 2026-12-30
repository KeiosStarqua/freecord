#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
cargo_home="${CARGO_HOME:-$HOME/.cargo}"
# Use the rustup proxy when ~/.cargo/bin is not on PATH (pinned rust-toolchain.toml).
if [ -d "$cargo_home/bin" ]; then export PATH="$cargo_home/bin:$PATH"; fi
# Pinned toolchain (rust-toolchain.toml) + stable path remap keep the
# committed WASM byte-identical so contract-derived IDs do not drift.
export RUSTFLAGS="--remap-path-prefix=$cargo_home=/workspace/scratch/24e42e1998fe/build/cargo"
cargo build --release --locked --target wasm32-unknown-unknown -p freecord -p freecord-registry -p freecord-vault-delegate -p freecord-preserve-delegate -p freecord-media-object -p freecord-discover
mkdir -p packages/contract-artifacts/dist
cp target/wasm32-unknown-unknown/release/freecord.wasm packages/contract-artifacts/dist/freecord.wasm
cp target/wasm32-unknown-unknown/release/freecord_registry.wasm packages/contract-artifacts/dist/freecord-registry.wasm
cp target/wasm32-unknown-unknown/release/freecord_vault_delegate.wasm packages/contract-artifacts/dist/freecord-vault-delegate.wasm
cp target/wasm32-unknown-unknown/release/freecord_preserve_delegate.wasm packages/contract-artifacts/dist/freecord-preserve-delegate.wasm
cp target/wasm32-unknown-unknown/release/freecord_media_object.wasm packages/contract-artifacts/dist/freecord-media-object.wasm
cp target/wasm32-unknown-unknown/release/freecord_discover.wasm packages/contract-artifacts/dist/freecord-discover.wasm
for w in freecord freecord-registry freecord-media-object freecord-discover; do
  node -e 'const m=new WebAssembly.Module(require("fs").readFileSync(process.argv[1])); console.log(process.argv[1],WebAssembly.Module.exports(m).map(e=>e.name).join(","));if(!WebAssembly.Module.exports(m).some(e=>e.name==="update_state"))process.exit(1)' "packages/contract-artifacts/dist/$w.wasm"
done
for w in freecord-vault-delegate freecord-preserve-delegate; do
  node -e 'const m=new WebAssembly.Module(require("fs").readFileSync(process.argv[1])); const x=WebAssembly.Module.exports(m).map(e=>e.name); console.log(process.argv[1],x.join(","));if(!x.includes("process"))process.exit(1)' "packages/contract-artifacts/dist/$w.wasm"
done
