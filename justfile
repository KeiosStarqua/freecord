# Freecord tasks (dev, build, test, release). `just` lists them. Seed never touches argv/log/git.
set shell := ["bash", "-euo", "pipefail", "-c"]

seed := env_var_or_default("FREECORD_PUBLISHER_SEED_FILE", env_var("HOME") + "/.config/freecord/keys/publisher.seed")
port := env_var_or_default("FREENET_PORT", "7509")

default:
    @just --list

# ---- setup & dev -----------------------------------------------------------

# Install workspace dependencies (frozen lockfile).
install:
    pnpm install --frozen-lockfile

# Download pinned freenet + fdev into .bin/.
setup:
    bash tools/scripts/setup-linux.sh

# Local lab: peer + seed + Kai/Mira.
lab:
    bash tools/scripts/try-freecord.sh

# Loopback UI against the local peer (PORT 8788, FREENET_PORT 7509).
dev:
    node tools/dev-server/server.mjs

# Agent JSON CLI: `just cli --help`.
cli *args:
    node apps/cli/src/index.mjs {{args}}

# ---- build -----------------------------------------------------------------

# Build the website container (apps/web/dist-website/index.html). Never builds wasm.
build-web:
    pnpm run build:web

# Preview the built website on port 8789.
preview:
    pnpm run dev:website

# Regenerate Tailwind output after changing classes.
css:
    pnpm --filter @freecord/web build:css

# ---- tests -----------------------------------------------------------------

# Unit tests (no peer needed).
test:
    pnpm test

# Rust workspace tests through pueue (group `rust`).
test-rust:
    id=$(pueue add --group rust --print-task-id --working-directory "$PWD" -- cargo test --workspace); \
    rc=0; pueue wait --quiet --status success "$id" || rc=$?; pueue log --full "$id" | tail -15; exit $rc

# ACL/contract tests on a local peer.
test-contracts:
    pnpm run test:contracts

# HTTP/server/bot/webhook tests on a local peer.
test-integration:
    pnpm run test:integration

# Two isolated peers (~2 min).
test-network:
    pnpm run test:network

# Playwright + Chromium UI tests.
test-browser:
    pnpm run test:browser

# Website container on a peer + Chromium.
test-container:
    pnpm run test:container

# Contract migration tests.
test-migrate:
    pnpm run test:migrate

# Full verification chain.
verify:
    pnpm run verify

# ---- publish ---------------------------------------------------------------

# Build the web app and publish it to the live `freecord` key on the local peer.
deploy-web:
    pnpm run build:web
    fdev -p {{port}} website update ./apps/web/dist-website --key freecord --timeout 45

# Push the current branch to both remotes.
push:
    git push origin HEAD
    git push tangled HEAD

# ---- contract & release ----------------------------------------------------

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
test-registry:
    id=$(pueue add --group rust --print-task-id --working-directory "$PWD" -- cargo test -p freecord-registry); \
    rc=0; pueue wait --quiet --status success "$id" || rc=$?; pueue log --full "$id" | tail -8; [ $rc -eq 0 ]
    node --test tests/transport-resolver.test.mjs tests/contracts-registry.test.mjs
    node tests/release.mjs

# Sign, then publish pointer + website. Commit contracts.json afterwards.
release: sign publish-registry publish-web
    @echo "Done. Now: git add packages/contract-artifacts/contracts.json && git commit && push origin + tangled"
