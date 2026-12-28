#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
cargo_home="${CARGO_HOME:-$HOME/.cargo}"
# Pinned toolchain (rust-toolchain.toml) + stable path remap keep the
# committed WASM byte-identical so contract-derived IDs do not drift.
export RUSTFLAGS="--remap-path-prefix=$cargo_home=/workspace/scratch/24e42e1998fe/build/cargo"
cargo build --release --locked --target wasm32-unknown-unknown -p freecord -p freecord-registry
mkdir -p packages/contract-artifacts/dist
cp target/wasm32-unknown-unknown/release/freecord.wasm packages/contract-artifacts/dist/freecord.wasm
cp target/wasm32-unknown-unknown/release/freecord_registry.wasm packages/contract-artifacts/dist/freecord-registry.wasm
for w in freecord freecord-registry; do
  node -e 'const m=new WebAssembly.Module(require("fs").readFileSync(process.argv[1])); console.log(process.argv[1],WebAssembly.Module.exports(m).map(e=>e.name).join(","));if(!WebAssembly.Module.exports(m).some(e=>e.name==="update_state"))process.exit(1)' "packages/contract-artifacts/dist/$w.wasm"
done
