import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

const root = new URL('..', import.meta.url).pathname
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const components = join(root, 'src/components')

test('exports point to existing files and shadcn components are complete', () => {
  assert.equal(existsSync(join(root, 'src/styles/globals.css')), true)
  assert.equal(existsSync(join(root, 'src/styles/theme.css')), true)
  const top = readdirSync(components).filter(name => name.endsWith('.tsx'))
  assert.ok(top.length >= 60, `expected shadcn components, got ${top.length}`)
  for (const name of ['button', 'dialog', 'combobox', 'accordion', 'sidebar', 'sonner']) {
    assert.ok(top.includes(`${name}.tsx`), `${name}.tsx missing`)
  }
  for (const name of ['button', 'dialog', 'accordion', 'card', 'login-centered']) {
    const path = name === 'login-centered'
      ? join(components, 'arc/blocks/login-centered/login-centered.tsx')
      : join(components, `arc/${name}/${name}.tsx`)
    assert.ok(existsSync(path), `${path} missing`)
  }
  assert.ok(existsSync(join(components, 'arc/foundation.css')), 'arc foundation missing')
  assert.ok(pkg.exports['./theme.css'] && pkg.exports['./globals.css'])
  assert.ok(pkg.dependencies['@freecord/design-tokens'], 'design-tokens dependency missing')
})

test('theme bridges shadcn and Arc tokens to @freecord/design-tokens', () => {
  const theme = readFileSync(join(root, 'src/styles/theme.css'), 'utf8')
  const globals = readFileSync(join(root, 'src/styles/globals.css'), 'utf8')
  for (const token of ['--color-background: var(--bg)', '--color-foreground: var(--text)', '--color-card: var(--surface)', '--color-primary: var(--purple)', '--color-destructive: var(--red)', '--color-ring: var(--accent)', '--color-highlight: var(--accent)']) {
    assert.ok(theme.includes(token), `missing mapping ${token}`)
  }
  assert.ok(theme.includes("body[data-theme='light']"), 'light theme bridge missing')
  assert.ok(!theme.includes('--background: oklch'), 'theme must not redefine raw shadcn palettes')
  assert.ok(globals.includes('@freecord/design-tokens/tailwind'))
  assert.ok(globals.includes('@freecord/design-tokens/css'))
  assert.ok(globals.includes('../components/arc/foundation.css'))
})

test('components.json stays on the Radix style used by Arc', () => {
  const config = JSON.parse(readFileSync(join(root, 'components.json'), 'utf8'))
  assert.equal(config.style, 'radix-nova')
  assert.equal(config.registries['@uiarc'], 'https://uiarc.dev/r/{name}.json')
})

test('avatars are generated deterministically from the person key', async () => {
  const { face } = await import('../src/freecord/avatar-art.ts')
  const alice = face(0, 'alice')
  assert.match(alice, /^<svg /)
  assert.equal(alice, face(0, 'alice'))
  assert.notEqual(alice, face(0, 'bob'))
  assert.notEqual(alice, face(1, 'alice'))
  assert.notEqual(alice, face(8, 'alice'))
  assert.notEqual(face(8, 'alice'), face(9, 'alice'))
  assert.doesNotMatch(alice, /<script/i)
})

test('community avatars are generated deterministically from the owner key', async () => {
  const { communityFace } = await import('../src/freecord/avatar-art.ts')
  const orbit = communityFace('orbit-owner')
  assert.match(orbit, /^<svg /)
  assert.match(orbit, /width="100%" height="100%"/)
  assert.equal(orbit, communityFace('orbit-owner'))
  assert.notEqual(orbit, communityFace('garden-owner'))
  assert.notEqual(orbit, communityFace(''))
  assert.doesNotMatch(orbit, /<script/i)
})
