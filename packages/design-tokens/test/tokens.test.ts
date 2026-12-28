import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  defaultTheme,
  designTokens,
  renderTokensCss,
  themeColors,
  themeNames,
  themeOverrides,
} from '../src/index.ts';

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

test('generated CSS matches the package and web copies', async (): Promise<void> => {
  const expected: string = renderTokensCss();
  assert.equal(designTokens.layout.topbar.height, '66px');
  assert.equal(designTokens.layout.composer.radius, '14px');
  assert.equal(designTokens.components.dialog.radius, '18px');
  const packageCss: string = await readFile(new URL('../tokens.css', import.meta.url), 'utf8');
  const webCss: string = await readFile(
    new URL('../../../apps/web/src/tokens.css', import.meta.url),
    'utf8',
  );
  assert.equal(packageCss, expected);
  assert.equal(webCss, expected);
});

test('theme CSS keeps the web root variables and overrides', (): void => {
  const css: string = renderTokensCss();
  for (const [name, value] of Object.entries(themeColors.dark)) {
    assert.ok(css.includes(`--${name}: ${value};`), `dark --${name}`);
  }
  for (const [name, value] of Object.entries(themeOverrides.light)) {
    assert.ok(css.includes(`--${name}: ${value};`), `light --${name}`);
  }
  assert.ok(css.includes('--bar: 66px;'));
  assert.ok(css.includes('--size: 15px;'));
  assert.ok(css.includes('body.dense {'));
  assert.ok(css.includes('--size: 14px;'));
});
