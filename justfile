# Freecord release tasks. `just` lists them. Seed never touches argv/log/git.
set shell := ["bash", "-euo", "pipefail", "-c"]

seed := env_var_or_default("FREECORD_PUBLISHER_SEED_FILE", env_var("HOME") + "/.config/freecord/keys/publisher.seed")
port := env_var_or_default("FREENET_PORT", "7509")

default:
    @just --list

# Frozen-contract + registry invariants (no side effects).
check:
    node tools/scripts/check-freeze.mjs

# Build both wasm through pueue (group `rust`); does not change the registry.
contract:
    id=$(pueue add --group rust --print-task-id --working-directory "$PWD" -- bash tools/scripts/contract.sh); \
    rc=0; pueue wait --quiet --status success "$id" || rc=$?; pueue log --full "$id" | tail -15; exit $rc

# Sign a fresh upgrade pointer for the current wasm (seed read from the file).
sign:
    test -s "{{seed}}" || { echo "missing publisher seed: {{seed}}" >&2; exit 1; }
    FREECORD_PUBLISHER_SEED="$(tr -d '\n' < "{{seed}}")" node tools/scripts/sign-pointer.mjs
    node tools/scripts/check-freeze.mjs

# Push the signed pointer to the release registry contract on the peer.
publish-registry:
    FREENET_PORT={{port}} node tools/scripts/publish-release.mjs

# Build and publish the website container to the live `freecord` key.
publish-web:
    FREENET_PORT={{port}} bash tools/scripts/release-web.sh

# Registry contract tests: Rust unit + real peer.
test:
    id=$(pueue add --group rust --print-task-id --working-directory "$PWD" -- cargo test -p freecord-registry); \
    rc=0; pueue wait --quiet --status success "$id" || rc=$?; pueue log --full "$id" | tail -8; [ $rc -eq 0 ]
    node --test tests/transport-resolver.test.mjs tests/contracts-registry.test.mjs
    node tests/release.mjs

# Sign, then publish pointer + website. Commit contracts.json afterwards.
release: sign publish-registry publish-web
    @echo "Done. Now: git add packages/contract-artifacts/contracts.json && git commit && push origin + tangled"
