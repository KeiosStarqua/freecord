import { readFile, readdir, writeFile } from 'node:fs/promises';
import { compileTokenFiles, type TokenFile } from '../src/dtcg.ts';
import { renderTokensCss } from '../src/css.ts';
import { renderRust } from '../src/rust.ts';
import { renderTailwindCss } from '../src/tailwind.ts';
import { designTokensFromCompiled, renderTokensTs } from '../src/ts.ts';

// DTCG JSON in `tokens/` is the source of truth. This script validates it and writes every
// generated output consumed by the web client (CSS/Tailwind/TypeScript) and native clients
// (the Rust crate).
const tokensDir = new URL('../tokens/', import.meta.url);
const files: TokenFile[] = [];

async function readJson(target: URL): Promise<unknown> {
  return JSON.parse(await readFile(target, 'utf8')) as unknown;
}

const rootEntries = await readdir(tokensDir, { withFileTypes: true });
for (const entry of rootEntries.sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name === 'config.json') continue;
  files.push({ name: `tokens/${entry.name}`, data: await readJson(new URL(entry.name, tokensDir)) });
}

const themesDir = new URL('themes/', tokensDir);
const themeEntries = await readdir(themesDir, { withFileTypes: true });
for (const entry of themeEntries.sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
  files.push({
    name: `tokens/themes/${entry.name}`,
    data: await readJson(new URL(entry.name, themesDir)),
  });
}

const configData = await readJson(new URL('config.json', tokensDir));
const compiled = compileTokenFiles(files, configData);
const design = designTokensFromCompiled(compiled);

const outputs: { target: URL; content: string }[] = [
  { target: new URL('../src/tokens.ts', import.meta.url), content: renderTokensTs(compiled) },
  { target: new URL('../tokens.css', import.meta.url), content: renderTokensCss(design) },
  { target: new URL('../tailwind.css', import.meta.url), content: renderTailwindCss(design) },
  {
    target: new URL('../../../crates/freecord-design-tokens/src/generated.rs', import.meta.url),
    content: renderRust(compiled),
  },
];

const check = process.argv.includes('--check');
if (check) {
  let stale = false;
  for (const { target, content } of outputs) {
    const current = await readFile(target, 'utf8').catch(() => '');
    if (current !== content) {
      console.error(`Out of date: ${target.pathname}`);
      stale = true;
    }
  }
  if (stale) {
    console.error('Run `pnpm --filter @freecord/design-tokens build` and commit the result.');
    process.exit(1);
  }
  console.log('design-tokens outputs are up to date');
} else {
  for (const { target, content } of outputs) await writeFile(target, content);
  console.log(
    `design-tokens outputs written (${outputs.map(o => `${o.target.pathname}: ${o.content.length}`).join(', ')})`,
  );
}
