import { Avatar, Style } from '@dicebear/core'
import lorelei from '@dicebear/styles/lorelei.json' with { type: 'json' }
import shapes from '@dicebear/styles/shapes.json' with { type: 'json' }

export const color = [
  '#b5a0fc',
  '#ffa6bd',
  '#6edccc',
  '#ffbb74',
  '#91b5ff',
  '#de9ff6',
  '#f69383',
  '#95cf8c',
];
const style = new Style(lorelei)
const cache = new Map<string, string>()
const communityStyle = new Style(shapes)
const communityCache = new Map<string, string>()

// 0..7 feminine, 8..15 masculine (DiceBear tags presets).
const presets = [
  { tags: ['hairLength:long', 'hairLength:medium', '!facialHair'] },
  { tags: ['hairLength:short', 'hairLength:bald', '!accessory', '!headwear'], beardProbability: 50 },
] as const
const count = color.length * presets.length

// DiceBear avatar derived from the person's stable key; `i` picks style and variation.
export const face = (i: number, seed = ''): string => {
  const value = ((Math.trunc(i) || 0) % count + count) % count
  const index = value % color.length
  const preset = presets[Math.floor(value / color.length)]
  const key = `${value}:${seed}`
  let svg = cache.get(key)
  if (!svg) {
    svg = new Avatar(style, {
      seed: `${seed}:${value}`,
      backgroundColor: [color[index]],
      ...preset,
    }).toString()
    if (cache.size >= 512) cache.clear()
    cache.set(key, svg)
  }
  return svg
}

// Abstract shapes (no face) seeded by the community owner key.
export const communityFace = (seed = ''): string => {
  let svg = communityCache.get(seed)
  if (!svg) {
    const hash = [...seed].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 0)
    svg = new Avatar(communityStyle, {
      seed,
      backgroundColor: [color[hash % color.length]],
    })
      .toString()
      .replace('<svg ', '<svg width="100%" height="100%" ')
    if (communityCache.size >= 256) communityCache.clear()
    communityCache.set(seed, svg)
  }
  return svg
}
