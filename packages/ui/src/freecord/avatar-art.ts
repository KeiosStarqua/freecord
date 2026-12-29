import { Avatar, Style } from '@dicebear/core'
import lorelei from '@dicebear/styles/lorelei.json' with { type: 'json' }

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

// DiceBear avatar derived from the person's stable key; `i` picks a variation.
export const face = (i: number, seed = ''): string => {
  const index = ((Math.trunc(i) || 0) % color.length + color.length) % color.length
  const key = `${index}:${seed}`
  let svg = cache.get(key)
  if (!svg) {
    svg = new Avatar(style, {
      seed: `${seed}:${index}`,
      backgroundColor: [color[index]],
    }).toString()
    if (cache.size >= 512) cache.clear()
    cache.set(key, svg)
  }
  return svg
}
