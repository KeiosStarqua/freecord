import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  defaultTheme,
  designTokens,
  renderTailwindCss,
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
