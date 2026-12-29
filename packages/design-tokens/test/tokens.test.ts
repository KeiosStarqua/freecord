import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import {
  defaultTheme,
  designTokens,
  renderTailwindCss,
  renderTokensCss,
  themeColors,
  themeNames,
  themeOverrides,
} from '../src/index.ts';
import { compileTokenFiles, type TokenFile } from '../src/dtcg.ts';
import { renderRust } from '../src/rust.ts';
import { designTokensFromCompiled, renderTokensTs } from '../src/ts.ts';

async function loadCompiled(): Promise<ReturnType<typeof compileTokenFiles>> {
  const tokensDir = new URL('../tokens/', import.meta.url);
  const files: TokenFile[] = [];
  for (const entry of await readdir(tokensDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name === 'config.json') continue;
    files.push({
      name: `tokens/${entry.name}`,
      data: JSON.parse(await readFile(new URL(entry.name, tokensDir), 'utf8')),
    });
  }
  const themesDir = new URL('themes/', tokensDir);
  for (const entry of await readdir(themesDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    files.push({
      name: `tokens/themes/${entry.name}`,
      data: JSON.parse(await readFile(new URL(entry.name, themesDir), 'utf8')),
    });
  }
  const config = JSON.parse(await readFile(new URL('config.json', tokensDir), 'utf8'));
  return compileTokenFiles(files, config);
}

test('default theme is dark and every theme exposes a complete semantic palette', (): void => {
  assert.equal(defaultTheme, 'dark');
  assert.deepEqual([...themeNames], ['dark', 'light', 'ink']);
  const keys: string[] = Object.keys(themeColors.dark);
  for (const name of themeNames) {
    assert.deepEqual(Object.keys(themeColors[name]), keys, name);
    for (const value of Object.values(themeColors[name])) {
      assert.match(value, /^#[0-9a-f]{3,8}$/i, `${name} color ${value}`);
    }
  }
});

test('light and ink overrides only contain theme overrides', (): void => {
  const baseKeys: string[] = Object.keys(themeColors.dark);
  for (const name of ['light', 'ink'] as const) {
    const overrideKeys: string[] = Object.keys(themeOverrides[name]);
    assert.ok(overrideKeys.length > 0);
    for (const key of overrideKeys) {
      assert.ok(baseKeys.includes(key), `${name}.${key}`);
      assert.equal(
        (themeColors[name] as Record<string, string>)[key],
        (themeOverrides[name] as Record<string, string>)[key],
      );
    }
  }
});

test('generated CSS matches the committed package outputs', async (): Promise<void> => {
  assert.equal(designTokens.layout.topbar.height, '66px');
  assert.equal(designTokens.layout.composer.radius, '14px');
  assert.equal(designTokens.components.dialog.radius, '18px');
  const read = (name: string): Promise<string> =>
    readFile(new URL(`../${name}`, import.meta.url), 'utf8');
  assert.equal(await read('tokens.css'), renderTokensCss());
  assert.equal(await read('tailwind.css'), renderTailwindCss());
});

test('Tailwind theme is derived from tokens', (): void => {
  const css: string = renderTailwindCss();
  assert.ok(css.startsWith('/* Generated'));
  for (const name of Object.keys(themeColors.dark)) {
    assert.ok(css.includes(`--color-${name}: var(--${name});`), `color ${name}`);
  }
  for (const [name, value] of Object.entries(designTokens.typography.fontSizes)) {
    assert.ok(css.includes(`--text-${name}: ${value};`), `text ${name}`);
  }
  for (const [name, value] of Object.entries(designTokens.radii)) {
    assert.ok(css.includes(`--radius-${name}: ${value};`), `radius ${name}`);
  }
  for (const [name, value] of Object.entries(designTokens.breakpoints)) {
    assert.ok(css.includes(`--breakpoint-${name}: ${value};`), `breakpoint ${name}`);
  }
  for (const name of Object.keys(designTokens.typography.fontWeights)) {
    assert.ok(css.includes(`--font-weight-${name}:`), `weight ${name}`);
  }
  assert.ok(css.includes('--color-avatar-8:'));
  assert.ok(css.includes('@custom-variant theme-light'));
  assert.ok(css.includes('@custom-variant theme-ink'));
  assert.ok(css.includes('@custom-variant dense'));
  assert.ok(css.includes('@utility z-notice {\n  z-index: 30;'));
  assert.ok(css.includes('@utility opacity-disabled {\n  opacity: 0.52;'));
  assert.ok(css.includes('@utility focus-ring'));
});

test('theme CSS keeps the web root variables and overrides', (): void => {
  const css: string = renderTokensCss();
  for (const [name, value] of Object.entries(themeColors.dark)) {
    assert.ok(css.includes(`--${name}: ${value};`), `dark --${name}`);
  }
  for (const [name, value] of Object.entries(themeOverrides.light)) {
    assert.ok(css.includes(`--${name}: ${value};`), `light --${name}`);
  }
  assert.ok(css.includes('--layout-topbar-height: 66px;'));
  assert.ok(css.includes('--layout-rail-indicator-compact-left: -12px;'));
  assert.ok(css.includes('--bar: 66px;'));
  assert.ok(css.includes('--size: 15px;'));
  assert.ok(css.includes('body.dense {'));
  assert.ok(css.includes('--size: 14px;'));
});

test('compiled DTCG tokens equal the generated TypeScript module', async (): Promise<void> => {
  const compiled = await loadCompiled();
  assert.deepEqual(designTokensFromCompiled(compiled), designTokens);
  assert.equal(
    await readFile(new URL('../src/tokens.ts', import.meta.url), 'utf8'),
    renderTokensTs(compiled),
  );
});

test('generated Rust crate matches the DTCG sources', async (): Promise<void> => {
  const compiled = await loadCompiled();
  assert.equal(
    await readFile(new URL('../../../crates/freecord-design-tokens/src/generated.rs', import.meta.url), 'utf8'),
    renderRust(compiled),
  );
});

test('DTCG compiler resolves aliases and rejects invalid token graphs', (): void => {
  const config = {
    defaultTheme: 'dark',
    themeNames: ['dark'],
    themeColorSchemes: { dark: 'dark' },
  };
  const theme = { themes: { dark: { bg: { $type: 'color', $value: '#112233' } } } };
  const compiled = compileTokenFiles(
    [
      {
        name: 'test.json',
        data: {
          spacing: {
            md: { $type: 'dimension', $value: { value: 16, unit: 'px' } },
            alias: { $type: 'dimension', $value: '{spacing.md}' },
          },
          ...theme,
        },
      },
    ],
    config,
  );
  const spacing = compiled.root.children.spacing as { children: Record<string, { value: unknown }> };
  assert.deepEqual(spacing.children.alias.value, { value: 16, unit: 'px' });

  assert.throws(
    () =>
      compileTokenFiles(
        [
          {
            name: 'cycle.json',
            data: {
              a: { $type: 'dimension', $value: '{b}' },
              b: { $type: 'dimension', $value: '{a}' },
              ...theme,
            },
          },
        ],
        config,
      ),
    /circular alias/,
  );
  assert.throws(
    () =>
      compileTokenFiles(
        [{ name: 'bad.json', data: { a: { $type: 'dimension', $value: '{missing}' }, ...theme } }],
        config,
      ),
    /does not exist/,
  );
  assert.throws(
    () =>
      compileTokenFiles(
        [{ name: 'bad.json', data: { a: { $type: 'color', $value: '#nope' }, ...theme } }],
        config,
      ),
    /invalid color/,
  );
  assert.throws(
    () =>
      compileTokenFiles(
        [
          { name: 'a.json', data: { a: { $type: 'number', $value: 1 }, ...theme } },
          { name: 'b.json', data: { a: { $type: 'number', $value: 2 } } },
        ],
        config,
      ),
    /duplicate token/,
  );
  assert.throws(
    () =>
      compileTokenFiles(
        [
          {
            name: 'themes.json',
            data: {
              themes: {
                dark: { bg: { $type: 'color', $value: '#112233' } },
                light: {
                  bg: { $type: 'color', $value: '#ffffff' },
                  side: { $type: 'color', $value: '#eeeeee' },
                },
              },
            },
          },
        ],
        { ...config, themeNames: ['dark', 'light'], themeColorSchemes: { dark: 'dark', light: 'light' } },
      ),
    /shape does not match/,
  );
});
