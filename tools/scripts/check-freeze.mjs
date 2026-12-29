#!/usr/bin/env node
// Verifies the frozen-contract invariant: the committed WASM matches
// contracts.json "current", and the registry is schema-v2 valid. CI runs this
// as `pnpm run check:freeze`; release scripts refuse to proceed when it fails.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { verify } from '@freecord/crypto';

const root = fileURLToPath(new URL('../..', import.meta.url));
const wasmPath = join(root, 'packages/contract-artifacts/dist/freecord.wasm');
const registryPath = join(root, 'packages/contract-artifacts/contracts.json');

const errors = [];
const fail = (msg) => errors.push(msg);
// FreeMedia immutable object contract: artifact must match the allowlisted code hash in the client.
try {
  const mediaWasm = readFileSync(join(root, 'packages/contract-artifacts/dist/freecord-media-object.wasm'));
  const proto = readFileSync(join(root, 'packages/media/src/protocol.ts'), 'utf8');
  const m = proto.match(/WASM_CODE_HASH_HEX\s*=\s*'([0-9a-f]{64})'/);
  if (!m) fail('protocol.ts is missing WASM_CODE_HASH_HEX');
  else {
    const h = bytesToHex(blake3(mediaWasm));
    if (h !== m[1]) fail('freecord-media-object.wasm blake3 ' + h + ' != protocol WASM_CODE_HASH_HEX ' + m[1]);
  }
} catch (e) {
  fail('media object artifact check failed: ' + e.message);
}
const isInt = (n) => typeof n === 'number' && Number.isInteger(n);
const isHex64 = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const isB64u = (s, len) => typeof s === 'string' && new RegExp(`^[A-Za-z0-9_-]{${len}}$`).test(s);

let registry;
try {
  registry = JSON.parse(readFileSync(registryPath, 'utf8'));
} catch (e) {
  console.error('check-freeze: contracts.json is not valid JSON: ' + e.message);
  process.exit(1);
}

// Discover directory contract: independent frozen artifact pinned in contracts.json.
try {
  const discoverWasm = readFileSync(join(root, 'packages/contract-artifacts/dist/freecord-discover.wasm'));
  if (!registry.discover || typeof registry.discover !== 'object' || !/^[0-9a-f]{64}$/.test(registry.discover.hash || ''))
    fail('contracts.json discover.hash must be a 64-char hex hash');
  else {
    const h = bytesToHex(blake3(discoverWasm));
    if (h !== registry.discover.hash)
      fail(`freecord-discover.wasm blake3 ${h} != contracts.json discover.hash ${registry.discover.hash}`);
  }
} catch (e) {
  fail('discover directory artifact check failed: ' + e.message);
}

// (1) committed WASM must match the published "current" hash.
const wasmHash = bytesToHex(blake3(readFileSync(wasmPath)));
if (!isHex64(registry.current)) fail('current is not a 64-char hex hash');
else if (wasmHash !== registry.current) fail(`dist/freecord.wasm blake3 ${wasmHash} != contracts.json current ${registry.current}`);

// (2) schema-v2 fields.
if (!isInt(registry.protocol)) fail('protocol must be an integer');
if (!isInt(registry.minProtocol)) fail('minProtocol must be an integer');
if (!isInt(registry.schema)) fail('schema must be an integer');
if (isInt(registry.protocol) && isInt(registry.minProtocol) && registry.minProtocol > registry.protocol)
  fail(`minProtocol ${registry.minProtocol} > protocol ${registry.protocol}`);

if (!Array.isArray(registry.legacy)) fail('legacy must be an array');
else {
  const seen = new Set();
  for (const entry of registry.legacy) {
    if (!entry || typeof entry !== 'object') { fail('legacy entry must be an object'); continue; }
    if (!isHex64(entry.hash)) fail(`legacy hash malformed: ${entry.hash}`);
    if (typeof entry.note !== 'string' || !entry.note) fail('legacy note must be a non-empty string');
    if (isHex64(entry.hash) && entry.hash === registry.current) fail('current hash appears in legacy');
    if (isHex64(entry.hash) && seen.has(entry.hash)) fail(`duplicate legacy hash ${entry.hash}`);
    if (isHex64(entry.hash)) seen.add(entry.hash);
    if (entry.protocol !== undefined && !isInt(entry.protocol)) fail('legacy protocol must be an integer');
  }
}

if (registry.publisher !== null && !isB64u(registry.publisher, 43))
  fail('publisher must be null or a 43-char base64url ed25519 key');

if (registry.pointer !== null) {
  const p = registry.pointer;
  if (!p || typeof p !== 'object' || Array.isArray(p)) fail('pointer must be an object');
  else {
    const body = p.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail('pointer.body must be an object');
    else {
      if (body.current !== registry.current) fail('pointer.body.current != contracts.json current');
      if (body.protocol !== registry.protocol) fail('pointer.body.protocol != protocol');
      if (body.minProtocol !== registry.minProtocol) fail('pointer.body.minProtocol != minProtocol');
      if (!isInt(body.issued) || body.issued <= 0) fail('pointer.body.issued must be a positive integer');
      if (!isB64u(p.sig, 86)) fail('pointer.sig must be an 86-char base64url signature');
      if (!isB64u(registry.publisher, 43)) fail('pointer present but publisher is not a 43-char base64url key');
      else {
        let ok = false;
        try { ok = verify(registry.publisher, body, p.sig); } catch { ok = false; }
        if (!ok) fail('pointer signature does not verify against publisher');
      }
    }
  }
}

// (2b) release-registry wasm: when pinned, it must match the committed artifact.
// A change here moves the registry address, so it is as frozen as `current`.
if (registry.release !== undefined && registry.release !== null) {
  const regWasm = join(root, 'packages/contract-artifacts/dist/freecord-registry.wasm');
  if (!registry.release || typeof registry.release !== 'object' || !isHex64(registry.release.hash))
    fail('release.hash must be a 64-char hex hash');
  else if (bytesToHex(blake3(readFileSync(regWasm))) !== registry.release.hash)
    fail('dist/freecord-registry.wasm blake3 != contracts.json release.hash (the registry address would move)');
  if (!isB64u(registry.publisher, 43)) fail('release pinned but publisher is not a 43-char base64url key');
}

// (3) best-effort: with a base ref arg, a changed wasm must also change the registry.
const base = process.argv[2];
if (base) {
  try {
    const changed = execFileSync('git', ['diff', '--name-only', base], { cwd: root, encoding: 'utf8' })
      .split('\n').filter(Boolean).map((f) => f.replaceAll('\\', '/'));
    const wasmChanged = changed.includes('packages/contract-artifacts/dist/freecord.wasm');
    const registryChanged = changed.includes('packages/contract-artifacts/contracts.json');
    if (wasmChanged && !registryChanged)
      fail(`dist/freecord.wasm changed vs ${base} but contracts.json did not (complete the generation steps)`);
  } catch {
    // best effort: an unresolvable base ref is not a freeze failure.
  }
}

if (errors.length) {
  for (const msg of errors) console.error('check-freeze: ' + msg);
  process.exit(1);
}
console.log('check-freeze: ok (current ' + registry.current + ', protocol ' + registry.protocol + ')');
