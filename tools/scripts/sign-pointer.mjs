#!/usr/bin/env node
// Sign an authenticated upgrade pointer and record the publisher in
// contracts.json. The publisher secret seed comes from the environment only;
// it must never be passed as argv or written to any log.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { sign, pub } from '@freecord/crypto';

const root = fileURLToPath(new URL('../..', import.meta.url));
const registryPath = join(root, 'packages/contract-artifacts/contracts.json');

const seed = process.env.FREECORD_PUBLISHER_SEED;
if (!seed || !/^[A-Za-z0-9_-]{43}$/.test(seed)) {
  console.error('sign-pointer: FREECORD_PUBLISHER_SEED must be a 43-char base64url ed25519 seed');
  process.exit(1);
}

const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
// Key order is fixed (current, protocol, minProtocol, issued): verify() signs
// the JSON text, so the order must match between sign and verify.
const body = {
  current: registry.current,
  protocol: registry.protocol,
  minProtocol: registry.minProtocol,
  issued: Math.floor(Date.now() / 1000),
};
registry.publisher = pub(seed);
registry.pointer = { body, sig: sign(seed, body) };
// Pin the frozen release-registry wasm: with `publisher` it fixes the registry
// contract address that clients read the newest pointer from.
registry.release = {
  hash: bytesToHex(blake3(readFileSync(join(root, 'packages/contract-artifacts/dist/freecord-registry.wasm')))),
};

writeFileSync(registryPath, JSON.stringify(registry, null, 2) + '\n');
console.log('sign-pointer: signed pointer for current ' + body.current + ' (publisher ' + registry.publisher + ')');
