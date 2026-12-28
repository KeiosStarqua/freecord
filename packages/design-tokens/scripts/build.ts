import { readFile, writeFile } from 'node:fs/promises';
import { renderTokensCss } from '../src/css.ts';

const css: string = renderTokensCss();
const targets: URL[] = [
  new URL('../tokens.css', import.meta.url),
  new URL('../../../apps/web/src/tokens.css', import.meta.url),
];
const check: boolean = process.argv.includes('--check');

if (check) {
  for (const target of targets) {
    const current: string = await readFile(target, 'utf8');
    if (current !== css) {
      console.error(`Out of date: ${target.pathname}`);
      console.error('Run `pnpm --filter @freecord/design-tokens build` and commit the result.');
      process.exit(1);
    }
  }
  console.log('design-tokens CSS is up to date');
} else {
  for (const target of targets) await writeFile(target, css);
  console.log(`design-tokens CSS written (${css.length} characters)`);
}
