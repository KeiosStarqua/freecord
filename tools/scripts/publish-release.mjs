#!/usr/bin/env node
// Publish the signed upgrade pointer from contracts.json into the release-registry
// contract on a Freenet peer, so already-installed clients can discover it.
// Run `sign-pointer.mjs` first: this script never sees the publisher seed, it only
// forwards the existing {body, sig} (the contract re-verifies the signature).
//   FREENET_PORT=7509 node tools/scripts/publish-release.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Transport, enc, dec } from '@freecord/transport/transport';
import { Registry, adopt } from '@freecord/transport/resolver';

const root = fileURLToPath(new URL('../..', import.meta.url));
const art = (f) => join(root, 'packages/contract-artifacts', f);
const registry = Registry(JSON.parse(readFileSync(art('contracts.json'), 'utf8')));
const fail = (m) => { console.error('publish-release: ' + m); process.exit(1); };

if (!registry.publisher || !registry.pointer) fail('contracts.json has no signed pointer (run sign-pointer.mjs first)');
if (!registry.release) fail('contracts.json has no release.hash (run sign-pointer.mjs, it records it)');
if (adopt({ ...registry, pointer: null }, registry.pointer).pointer === null) fail('pointer does not verify against publisher');

const wasm = new Uint8Array(readFileSync(art('dist/freecord-registry.wasm')));
const url = 'ws://127.0.0.1:' + (process.env.FREENET_PORT || '7509') + '/v1/contract/command';
const t = new Transport(url, wasm);
const hex = Array.from(t.hash, (b) => b.toString(16).padStart(2, '0')).join('');
if (hex !== registry.release.hash) fail(`dist/freecord-registry.wasm ${hex} != contracts.json release.hash ${registry.release.hash}`);

const record = { body: registry.pointer.body, sig: registry.pointer.sig };
try {
  try {
    await t.push(registry.publisher, record);
  } catch (e) {
    if (!/not found|missing contract/i.test(e?.message)) throw e;
    await t.put(registry.publisher, enc(record));
  }
  const got = dec(await t.fetch(registry.publisher, t.hash));
  if (got.body.issued < record.body.issued) fail(`peer still holds issued ${got.body.issued} < ${record.body.issued}`);
  console.log(`publish-release: registry ${t.describe(registry.publisher).id}`);
  console.log(`publish-release: current ${got.body.current} protocol ${got.body.protocol} min ${got.body.minProtocol} issued ${got.body.issued}`);
} catch (e) {
  fail(e?.message || String(e));
} finally {
  t.close();
}
