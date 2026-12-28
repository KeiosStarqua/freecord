#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../contracts"
cargo build --release --locked --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/freecord.wasm ../app/freecord.wasm
node -e 'const m=new WebAssembly.Module(require("fs").readFileSync("../app/freecord.wasm")); console.log(WebAssembly.Module.imports(m),WebAssembly.Module.exports(m));if(!WebAssembly.Module.exports(m).some(e=>e.name==="update_state"))process.exit(1)'
