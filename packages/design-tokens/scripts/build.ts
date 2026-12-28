import { readFile, writeFile } from 'node:fs/promises';
import { renderTokensCss } from '../src/css.ts';
import { renderTailwindCss } from '../src/tailwind.ts';

// Package outputs only: apps/web consumes them through the `@freecord/design-tokens/css`
// and `@freecord/design-tokens/tailwind` exports, so there are no copies inside apps/web.
const outputs: { target: URL; content: string }[] = [
  { target: new URL('../tokens.css', import.meta.url), content: renderTokensCss() },
  { target: new URL('../tailwind.css', import.meta.url), content: renderTailwindCss() },
];
const check: boolean = process.argv.includes('--check');

if (check) {
  for (const { target, content } of outputs) {
    const current: string = await readFile(target, 'utf8').catch(() => '');
    if (current !== content) {
      console.error(`Out of date: ${target.pathname}`);
      console.error('Run `pnpm --filter @freecord/design-tokens build` and commit the result.');
      process.exit(1);
    }
  }
  console.log('design-tokens CSS is up to date');
} else {
  for (const { target, content } of outputs) await writeFile(target, content);
  console.log(`design-tokens CSS written (${outputs.map(o => o.content.length).join(' + ')} characters)`);
}
