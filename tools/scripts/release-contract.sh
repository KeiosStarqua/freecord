#!/usr/bin/env bash
# Start a new contract generation: rebuild the WASM, then fail with the exact
# registry steps a human must complete before the freeze is valid again.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "${FREECORD_NEW_GENERATION:-}" != "1" ]]; then
  echo 'release:contract refused: set FREECORD_NEW_GENERATION=1 to start a new contract generation (this changes the contract key).' >&2
  exit 1
fi

bash tools/scripts/contract.sh

echo
echo '== New contract generation built =='
echo 'dist/freecord.wasm was rebuilt. The registry is now out of date; complete these steps, then re-run check:freeze:'
echo '  1. move the previous hash into legacy[] (newest first) with a note'
echo '  2. set current = blake3(packages/contract-artifacts/dist/freecord.wasm)'
echo '  3. set protocol/minProtocol (bump protocol only if the wire format changed)'
echo '  4. sign the pointer:  FREECORD_PUBLISHER_SEED=... node tools/scripts/sign-pointer.mjs'
echo '  5. reconcile via the transport resolver, then pnpm run test:migrate'
echo

node tools/scripts/check-freeze.mjs
