import { attachment } from './model.ts';
import { beautifyFreenetLabel, resolveFreenetUrl } from './freenet-links.ts';
export const esc = (s: unknown): string =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c],
  );
export const cIcon = (t: string): string =>
  ({
    voice: 'Volume2',
    text: 'Hash',
    stage: 'Radio',
    announcement: 'Megaphone',
    forum: 'MessagesSquare',
    dm: 'AtSign',
  } as Record<string, string>)[t] || 'Hash';
export const time = (d: string | number | Date): string =>
  new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const day = (d: string | number | Date): string =>
  new Date(d).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
export const emoji = [
  '🔥',
  '💜',
  '👍',
  '👀',
  '✨',
  '🚀',
  '❤️',
  '🙌',
  '😄',
  '🎉',
  '😂',
  '🥲',
  '👏',
  '😘',
  '💯',
  '👋',
  '🤝',
  '🌙',
  '💡',
  '😭',
  '🫡',
  '👎',
  '🤔',
  '✅',
  '🛠️',
  '⚡',
  '🎧',
  '🌱',
  '💫',
  '🐈',
  '🍵',
  '🌈',
  '🤯',
  '🥳',
  '💀',
  '🤣',
  '📌',
  '❤️‍🔥',
  '🎨',
  '🙏',
  '⭐',
  '🌊',
];
import { color, face } from '@freecord/ui/freecord/avatar-art';
export { color, face };
export const avatarIndex = (m: any, k: string | undefined): number => {
  const i = m.statuses.get(k)?.avatar;
  if (Number.isInteger(i) && i >= 0 && i < 16) return i;
  let h = 0;
  for (let j = 0; j < (k?.length || 0); j++) h = (h * 31 + k!.charCodeAt(j)) >>> 0;
  return h % 16;
};
export const nick = (m: any, k?: string): string => m.byKey.get(k)?.nickname || k?.slice(0, 8) || 'Former member';
export const role = (m: any, k: string): any => m.space.roles.find((r: any) => r.id === m.space.assign[k]);
export const hue = (m: any, k: string): string => role(m, k)?.color || color[avatarIndex(m, k) % color.length];
export function rich(s: unknown, m: any): string {
  const segments = String(s).split(
    /(```[\s\S]{1,10000}?```|`[^`\n]{1,1000}`|\*\*[^*\n]{1,1000}\*\*|~~[^~\n]{1,1000}~~|\|\|[^|\n]{1,1000}\|\||https?:\/\/[^\s<>"']+|freenet:(?:\/\/)?[^\s<>"']+|[@#][\p{L}\p{N}_-]+|:[a-zA-Z0-9_-]+:|\*[^*\n]{1,1000}\*)/gu,
  );
  return segments
    .map((t, i) => {
      const x = esc(t);
      if (i % 2 === 0) return x;
      if (t.startsWith('http') || /^freenet:/i.test(t)) {
        const href = resolveFreenetUrl(t) ?? t;
        const label = beautifyFreenetLabel(t) ?? t;
        return '<a rel="noopener noreferrer nofollow" target="_blank" href="' + esc(href) + '">' + esc(label) + '</a>';
      }
      if (t[0] === '@') return '<span class="mention">' + x + '</span>';
      if (t[0] === '#') {
        const c = m.space.channels.find((v: any) => v.name === t.slice(1));
        return c ? '<button data-act="channel" data-id="' + esc(c.id) + '" class="mention">' + x + '</button>' : x;
      }
      if (t[0] === ':') {
        const e = m.space.emotes.find((v: any) => v.name === t.slice(1, -1));
        if (e && attachment({ name: e.name, url: e.src })?.url.startsWith('data:image'))
          return '<img class="emote" alt="' + x + '" src="' + e.src + '">';
        return x;
      }
      const pair: [string, number] = t.startsWith('```')
        ? ['pre', 3]
        : t[0] === '`'
          ? ['code', 1]
          : t[0] === '|'
            ? ['button', 2]
            : t[0] === '~'
              ? ['del', 2]
              : t[1] === '*'
                ? ['strong', 2]
                : ['em', 1];
      const [tag, n] = pair;
      return (
        '<' +
        tag +
        (tag === 'button' ? ' class="spoiler" data-act="reveal"' : '') +
        '>' +
        esc(t.slice(n, -n)) +
        '</' +
        tag +
        '>'
      );
    })
    .join('');
}
