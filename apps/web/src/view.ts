import { I } from './icons.ts';
import { attachment } from './model.ts';
export const esc = (s: unknown): string =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c],
  );
export const btn = (op: string, icon: string, label: string, id = '', cls = '', n = 18): string =>
  `<button class="ic ${cls}" title="${esc(label)}" aria-label="${esc(label)}" data-act="${op}" data-id="${esc(id)}">${I(icon, n)}</button>`;
export const action = (op: string, label: string, icon = '', id = '', cls = ''): string =>
  `<button data-act="${op}" data-id="${esc(id)}" class="${cls}">${icon ? I(icon, 17) : ''}${esc(label)}</button>`;

export const fieldInput = (label: string, name: string, value: string | number = '', max = 48, type = 'text', required = true): string =>
  `<label>${esc(label)}<input type="${type}" name="${name}" value="${esc(value)}" maxlength="${max}" ${required ? 'required' : ''}></label>`;
export const fieldArea = (label: string, name: string, value = '', max = 1000, required = true): string =>
  `<label>${esc(label)}<textarea name="${name}" rows="3" maxlength="${max}" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;
export const fieldCheck = (label: string, name: string, yes = false): string =>
  `<label class="row"><input type="checkbox" name="${name}" ${yes ? 'checked' : ''}>${esc(label)}</label>`;
export const fieldSelect = (label: string, name: string, opts: [string, string][], value?: string | number): string =>
  `<label>${label}<select name="${name}">${opts.map(([k, v]) => `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
export const iconList = (list: string[][]): string =>
  '<div class="list">' + list.map((a) => action(...(a as [string, string, string?, string?, string?]))).join('') + '</div>';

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
  return Number.isInteger(i) && i >= 0 && i < 8 ? i : (k?.charCodeAt(0) || 0) % 8;
};
export function avatar(m: any, k: string, size = 40): string {
  const i = avatarIndex(m, k);
  return `<button class="avatar" style="--size:${size}px" data-act="person" data-id="${esc(k)}" aria-label="View ${esc(nick(m, k))}">${face(i)}</button>`;
}
export const nick = (m: any, k?: string): string => m.byKey.get(k)?.nickname || k?.slice(0, 8) || 'Former member';
export const role = (m: any, k: string): any => m.space.roles.find((r: any) => r.id === m.space.assign[k]);
export const hue = (m: any, k: string): string => role(m, k)?.color || color[avatarIndex(m, k)];
export const empty = (icon: string, head: string, info = ''): string =>
  `<div class="empty">${I(icon, 32)}<h3>${esc(head)}</h3><p>${esc(info)}</p></div>`;
export function rich(s: unknown, m: any): string {
  const segments = String(s).split(
    /(```[\s\S]{1,10000}?```|`[^`\n]{1,1000}`|\*\*[^*\n]{1,1000}\*\*|~~[^~\n]{1,1000}~~|\|\|[^|\n]{1,1000}\|\||https?:\/\/[^\s<>"']+|[@#][\p{L}\p{N}_-]+|:[a-zA-Z0-9_-]+:|\*[^*\n]{1,1000}\*)/gu,
  );
  return segments
    .map((t, i) => {
      const x = esc(t);
      if (i % 2 === 0) return x;
      if (t.startsWith('http'))
        return '<a rel="noopener noreferrer nofollow" target="_blank" href="' + x + '">' + x + '</a>';
      if (t[0] === '@') return '<span class="mention">' + x + '</span>';
      if (t[0] === '#') {
        const c = m.space.channels.find((v: any) => v.name === t.slice(1));
        return c ? action('channel', t, '', c.id, 'mention') : x;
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
export function media(p: any): string {
  if (p.art)
    return (
      '<button data-act="preview" data-id="' +
      esc(p.id) +
      '" class="picture"><img src="/field.svg" alt="Dusk across a violet mountain lake"/></button>'
    );
  const f = p.file;
  if (!f)
    return p.data?.file?.parts
      ? '<small>Attachment unavailable · part of this file has left room history</small>'
      : '';
  if (f.url.startsWith('data:image/'))
    return `<button data-act="preview" data-id="${esc(p.id)}" class="picture"><img src="${f.url}" alt="${esc(f.name)}"></button>`;
  if (f.url.startsWith('data:audio/'))
    return `<audio controls preload="metadata" src="${f.url}"></audio>`;
  return `<a href="${f.url}" class="file" download="${esc(f.name)}">${I('File', 22)}${esc(f.name)}${I('Download')}</a>`;
}
export function poll(p: any): string {
  if (!p.options) return '';
  const expired = p.deadline && p.deadline < Date.now();
  return `<div class="poll">${p.event ? '<div class="row">' + I('Calendar') + esc(new Date(p.event).toLocaleString()) + '</div>' : ''}${p.options
    .map((o: any, i: number) => {
      const n = [...p.votes.values()].filter((v) => v === i).length;
      return `<button class="${p.votes.get(p.self) === i ? 'voted' : ''}" data-act="vote" data-id="${esc(p.id)}" data-option="${i}" ${expired ? 'disabled' : ''} style="--share:${(100 * n) / (p.votes.size || 1)}%"><span>${esc(o)}</span><b>${n}</b></button>`;
    })
    .join(
      '',
    )}<small>${p.votes.size} votes ${expired ? ' · Closed' : p.deadline ? ' · Closes ' + new Date(p.deadline).toLocaleString() : ''}</small></div>`;
}

// One component for every secret phrase (recovery phrase, passphrase): hidden by default, with a show/hide toggle.
const eyeButton = (shown: boolean, what: string): string =>
  `<button type="button" class="ic secret-toggle" data-act="secret-toggle" aria-pressed="${shown}" aria-label="${shown ? 'Hide' : 'Show'} ${esc(what)}" title="${shown ? 'Hide' : 'Show'}">${I(shown ? 'EyeOff' : 'Eye', 17)}</button>`;
export const secretField = (
  label: string,
  name: string,
  { required = true, max = 1000, hint = '' }: { required?: boolean; max?: number; hint?: string } = {},
): string =>
  `<label>${esc(label)}<span class="secret"><input type="password" name="${esc(name)}" data-secret maxlength="${max}" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" ${required ? 'required' : ''}>${eyeButton(false, label)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
export const secretWords = (phrase: string, label = 'recovery phrase'): string => {
  const words = String(phrase).split(' ');
  return `<div class="secret secret-words">${eyeButton(false, label)}<div class="recovery-words" role="group" aria-label="${esc(label)}">${words.map((w, i) => `<span><small>${i + 1}</small><b>${esc(w)}</b></span>`).join('')}</div></div>`;
};
