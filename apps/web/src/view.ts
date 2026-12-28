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
const index = (m: any, k: string | undefined): number => {
  const i = m.statuses.get(k)?.avatar;
  return Number.isInteger(i) && i >= 0 && i < 8 ? i : (k?.charCodeAt(0) || 0) % 8;
};
// Eight hand-drawn miniature profile illustrations
const shapes = [
  '<path fill="#392b61" d="M6 41Q0 18 14 12L11 5 22 9 33 5 32 12Q49 12 43 42Z"/><rect x="9" y="17" width="30" height="20" rx="10" fill="#f1e7ff"/><circle cx="18" cy="27" r="3"/><circle cx="30" cy="27" r="3"/><path d="M21 31q3 3 6 0" stroke="#6b559d" fill="none" stroke-width="2"/>',
  '<ellipse cx="14" cy="15" rx="6" ry="13" fill="#ffeded" transform="rotate(-17 14 15)"/><ellipse cx="32" cy="15" rx="6" ry="14" fill="#ffeded" transform="rotate(17 32 15)"/><ellipse cx="24" cy="32" rx="18" ry="16" fill="#fff6ec"/><circle cx="17" cy="29" r="2.3"/><circle cx="31" cy="29" r="2.3"/><path d="M21 33h6l-3 3Z" fill="#cc667e"/><path d="M9 34h6m18 0h6" stroke="#ffa7af" stroke-width="3"/>',
  '<path d="M11 37Q0 19 13 10L11 4 29 8 38 3 40 17Q50 38 33 43H8Z" fill="#154855"/><path fill="#76f5d9" d="M9 18l12 6-6 3zM37 18l-11 6 6 3Z"/><path fill="#ffe88d" d="M21 28h6l-3 5Z"/>',
  '<path d="M6 30 7 5 19 14Q26 12 30 14L42 4 41 31Q34 46 24 45T6 30" fill="#f16d38"/><path d="M6 25 24 35 42 25Q38 44 24 45T6 25" fill="#fff0d0"/><circle cx="15" cy="23" r="3"/><circle cx="33" cy="23" r="3"/><path d="M19 31h10l-5 6Z"/>',
  '<path d="M23 9v7" stroke="#27324d" stroke-width="3"/><circle cx="23" cy="8" r="4" fill="#fcf7c8"/><rect x="6" y="14" width="36" height="28" rx="12" fill="#eef7ff"/><rect x="10" y="18" width="28" height="18" rx="9" fill="#233867"/><path d="M17 24v6m14-6v6" stroke="#8af7f9" stroke-width="4"/>',
  '<path d="M5 45V23Q4 5 24 6T43 23V45L33 39 24 45 15 39Z" fill="#fff0ff"/><ellipse cx="18" cy="22" rx="3" ry="5"/><ellipse cx="30" cy="22" rx="3" ry="5"/><path d="M20 29q4 7 8 0" fill="#e98794"/>',
  '<circle cx="13" cy="14" r="9" fill="#793d46"/><circle cx="35" cy="14" r="9" fill="#793d46"/><circle cx="24" cy="28" r="18" fill="#9c5851"/><ellipse cx="24" cy="34" rx="10" ry="8" fill="#ffc496"/><circle cx="16" cy="23" r="3"/><circle cx="32" cy="23" r="3"/><circle cx="24" cy="31" r="3"/>',
  '<circle cx="13" cy="17" r="9" fill="#5a9f59"/><circle cx="35" cy="17" r="9" fill="#5a9f59"/><ellipse cx="24" cy="29" rx="20" ry="15" fill="#e4f7ae"/><circle cx="13" cy="17" r="4"/><circle cx="35" cy="17" r="4"/><path d="M15 29q9 8 18 0" stroke="#51905d" stroke-width="3" fill="none"/>',
];
export const face = (i: number): string =>
  `<svg viewBox="0 0 48 48" fill="#292338" aria-hidden="true"><rect width="48" height="48" fill="${color[i]}"/>${shapes[i]}</svg>`;
export function avatar(m: any, k: string, size = 40): string {
  const i = index(m, k);
  return `<button class="avatar" style="--size:${size}px" data-act="person" data-id="${esc(k)}" aria-label="View ${esc(nick(m, k))}">${face(i)}</button>`;
}
export const nick = (m: any, k?: string): string => m.byKey.get(k)?.nickname || k?.slice(0, 8) || 'Former member';
export const role = (m: any, k: string): any => m.space.roles.find((r: any) => r.id === m.space.assign[k]);
export const hue = (m: any, k: string): string => role(m, k)?.color || color[index(m, k)];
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
