// Runs every tests/e2e/*.spec.mjs (or those matching argv filters) one after
// another, each in its own process with its own peer port. Exits non-zero if
// any spec fails; prints a summary.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const filters = process.argv.slice(2);
const base = Number(process.env.TEST_PEER_PORT || 18800);
const specs = readdirSync(here)
  .filter((f) => f.endsWith('.spec.mjs'))
  .filter((f) => !filters.length || filters.some((x) => f.includes(x)))
  .sort();
if (!specs.length) {
  console.error('No specs matched');
  process.exit(1);
}
const results = [];
for (const [i, file] of specs.entries()) {
  const started = Date.now();
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [join(here, file)], {
      stdio: 'inherit',
      env: { ...process.env, TEST_PEER_PORT: String(base + i * 3) },
    });
    child.on('exit', (c) => resolve(c ?? 1));
  });
  results.push({ file, code, s: Math.round((Date.now() - started) / 1000) });
}
console.log('\n' + results.map((r) => `${r.code ? 'FAIL' : 'PASS'}  ${r.file}  (${r.s}s)`).join('\n'));
process.exit(results.some((r) => r.code) ? 1 : 0);
