import {seal,restore,generateRecoveryPhrase,deriveRecovery,validateRecoveryPhrase} from './vault.mjs'
const native=globalThis.freecordClient
const cacheMem=new Map()
const storage=native?{getItem:k=>cacheMem.get(k)??null,setItem:(k,v)=>cacheMem.set(k,v)}:localStorage
import { I } from './icons.mjs';
import { build, pack, canPost, attachment } from './model.mjs';
import {
  esc,
  btn,
  action,
  cIcon,
  time,
  day,
  emoji,
  color,
  face,
  avatar,
  nick,
  role,
  hue,
  empty,
  rich,
  media,
  poll,
} from './view.mjs';
import { Voice } from './voice.mjs';
const $ = (s) => document.querySelector(s),
  root = $('#layout'),
  modal = $('#modal'),
  chat = $('#chat'),
  draft = $('#draft');
const session = native?{mode:'Web contract',profile:'web',ice:[]}:await (await fetch('/session')).json();
const key = 'freecord-' + session.profile;
const get = (k, d) => {
  try {
    return JSON.parse(storage.getItem(key + k)) ?? d;
  } catch {
    return d;
  }
};
const set = (k, v) => storage.setItem(key + k, JSON.stringify(v));
const pref = get('prefs', { theme: 'dark', density: false, alerts: false });
const apply = () => {
  document.body.dataset.theme = pref.theme;
  document.body.classList.toggle('dense', !!pref.density);
};
apply();
let m,
  rooms = [],
  room = '',
  dest = 'general',
  thread = '',
  reply = '',
  edit = '',
  file = null,
  etag = '',
  working = false,
  tag = '',
  drawer = '',
  mode = 'chat',
  scroll = true,
  online = false,
  timer,
  record,
  recordTimer,
  refreshing,
  search = '',
  pendingInvite = '',
  lastSnapshot = 0;
let local = {};
const save = () => set('.' + room, local);
const isDM = () => dest.startsWith('@');
const current = () =>
  isDM()
    ? { id: dest, type: 'dm', name: nick(m, dest.slice(1)), topic: 'Private · Freecord direct message' }
    : m.space.channels.find((x) => x.id === dest) || m.space.channels[0];
const posts = () =>
  [...m.posts, ...m.dms].filter(
    (p) =>
      !p.join &&
      !local.blocked.includes(p.key) &&
      (!p.dm || !local.blocked.includes(p.channel.slice(1))),
  );
const recordOf = (id) => posts().find((p) => p.id === id);
const draftKey = () => room + '-' + dest + '-' + thread;
const error = (e) => notice(e?.message || e, true);
function notice(msg, bad = false) {
  if (modal.open) modal.append($('#notice'));
  else document.body.append($('#notice'));
  clearTimeout(timer);
  $('#notice').textContent = msg;
  $('#notice').className = bad ? 'bad show' : 'show';
  timer = setTimeout(() => ($('#notice').className = ''), bad ? 6500 : 3200);
}
async function api(op, args = {}, cache = false) {
  if(native){
     const value=await native.call(op,{room,...args})
     if(op==='snapshot'){
       const tag=JSON.stringify([value.space.v,value.messages.map(x=>[x.message_id,x.edited,x.content,x.reactions]),value.inbox,value.reports,value.moderation,value.presence,value.requests,value.activity])
       if(cache&&etag===tag)return null
       value.tag=tag
     }
     return value
  }
  const res = await fetch('/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-freecord': session.token,
      ...(cache && etag ? { 'If-None-Match': etag } : {}),
    },
    body: JSON.stringify({ op, room, ...args }),
  });
  if (res.status === 304) return null;
  const out = await res.json();
  if (!res.ok) throw Error(out.error);
  if (op === 'snapshot') Object.defineProperty(out, 'tag', { value: res.headers.get('etag') });
  return out;
}
const voice = new Voice(api, error, () => refresh(true), session.ice);
function dialog(title, html, callback, submit = 'Save') {
  document.body.append($('#notice'));
  modal.innerHTML = `<form><header><h2>${esc(title)}</h2>${btn('close', 'X', 'Close')}</header><div class="form">${html}</div>${callback ? `<footer>${action('close', 'Cancel')}<button type="submit" class="primary">${esc(submit)}</button></footer>` : ''}</form>`;
  for (const b of modal.querySelectorAll('button:not([type])')) b.type = 'button';
  modal.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    if (!callback || working) return;
    const f = e.target;
    const submitBtn = f.querySelector('[type=submit]');
    const label = submitBtn.textContent;
    let next = label;
    try {
      working = true;
      submitBtn.disabled = true;
      f.querySelector('.form-error')?.remove();
      const fields = Object.fromEntries(new FormData(f));
      await callback(fields);
      if (modal.contains(f)) modal.close();
    } catch (e) {
      // Keep the message next to the form so it cannot vanish before it is read.
      if (modal.open && modal.contains(f)) {
        const box = Object.assign(document.createElement('p'), {
          className: 'form-error text-red border border-red rounded-2xl px-12 py-10 text-md',
          role: 'alert',
        });
        box.textContent = e?.message || String(e);
        f.querySelector('.form').append(box);
        box.scrollIntoView({ block: 'nearest' });
        if (e?.done != null) next = 'Retry';
      } else error(e);
    } finally {
      working = false;
      submitBtn.disabled = false;
      submitBtn.textContent = next;
      f.querySelector('.progress')?.remove();
    }
  };
  if (!modal.open) modal.showModal();
}
const close = () => modal.close();
async function newRecoveryIdentity() {
  const phrase = generateRecoveryPhrase();
  const { vaultToken } = await deriveRecovery(phrase);
  await native.createAutoVault(vaultToken);
  return phrase;
}
async function showBackup(phrase) {
  if (!native) return;
  const recovery = validateRecoveryPhrase(phrase || generateRecoveryPhrase());
  const data = await seal(native.users, recovery);
  const words = recovery.split(' ');
  dialog(
    'Your recovery phrase',
    `<p><b>Write down these 24 words in order and keep them somewhere safe.</b> Anyone with these words can recover your identity.</p>` +
      `<div class="recovery-words" aria-label="24-word recovery phrase">${words.map((w, i) => `<span><small>${i + 1}</small>${esc(w)}</span>`).join('')}</div>` +
      `<textarea name="phrase" hidden readonly>${esc(recovery)}</textarea>` +
      `<label>Encrypted backup<textarea name="backup" rows="5" readonly>${esc(data)}</textarea></label>` +
      `<small>Never share your recovery phrase with anyone. The encrypted backup is protected by this phrase and contains no key in plaintext.</small>` +
      action('copy-key', 'Copy recovery phrase', 'Copy', recovery) +
      action('copy-key', 'Copy backup', 'Copy', data),
    async () => {
      const a = document.createElement('a');
      a.download = 'freecord-vault.json';
      a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    },
    'Download',
  );
}
const input = (label, name, value = '', max = 48, type = 'text', required = true) =>
  `<label>${esc(label)}<input type="${type}" name="${name}" value="${esc(value)}" maxlength="${max}" ${required ? 'required' : ''}></label>`;
const area = (label, name, value = '', max = 1000, required = true) =>
  `<label>${esc(label)}<textarea name="${name}" rows="3" maxlength="${max}" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;
const check = (label, name, yes = false) =>
  `<label class="row"><input type="checkbox" name="${name}" ${yes ? 'checked' : ''}>${esc(label)}</label>`;
const select = (label, name, opts, value) =>
  `<label>${label}<select name="${name}">${opts.map(([k, v]) => `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
modal.addEventListener('close', () => {
  if (!modal.open) document.body.append($('#notice'));
});
const yes = (title, desc, fn, go = 'Confirm') => dialog(title, '<p>' + esc(desc) + '</p>', fn, go);
const iconList = (list) => '<div class="list">' + list.map((a) => action(...a)).join('') + '</div>';
function reset() {
  edit = '';
  reply = '';
  file = null;
  thread = '';
  drawer = '';
  search = '';
  scroll = true;
  mode = 'chat';
}
function loading(text) {
  root.classList.add('splash');
  chat.innerHTML =
    '<div class="welcome"><div class="hill"></div><img width="56" src="/logo.svg" alt=""><h1>Freecord</h1><p role="status">' +
    esc(text) +
    '</p><small>A new peer may take a minute to load a room.</small></div>';
}
async function boot(to) {
  if (!m) loading('Connecting to your Freenet peer…');
  try {
    rooms = await api('rooms');
    rooms.sort(
      (a, b) =>
        (b.name === 'Orbit Studio') - (a.name === 'Orbit Studio') || a.name.localeCompare(b.name),
    );
    if (!rooms.length) {
      if (voice.sid) await voice.leave(false);
      welcome();
      return;
    }
    const target =
      [to, get('last', ''), rooms.find((x) => x.name === 'Orbit Studio')?.owner_key].find((id) =>
        rooms.some((x) => x.owner_key === id),
      ) || rooms[0].owner_key;
    if (target !== room || !m) {
      if (voice.sid) await voice.leave(rooms.some((r) => r.owner_key === room));
      room = target;
      etag = '';
      set('last', room);
      m = null;
      reset();
      loading('Syncing messages and members…');
      $('#panel').innerHTML = '';
      local = get('.' + room, { blocked: [], saved: [], mute: [], read: {} });
      dest = local.dest || 'general';
      draft.value = get(draftKey(), '');
      await refresh(true);
    } else await refresh(true);
  } catch (e) {
    if (!m) welcome(e.message);
    else error(e);
  }
}
function welcome(msg = '') {
  m = null;
  room = '';
  root.classList.add('splash');
  $('#panel').innerHTML = '';
  $('#rail').innerHTML = '';
  $('#side').innerHTML = '';
  $('#people').innerHTML = '';
  $('#top').innerHTML = '';
  chat.innerHTML = `<div class="welcome"><div class="hill"></div><img src="/logo.svg" width="56"><h1>Freecord</h1><p>${esc(msg || 'Your communities on Freenet. Create a private space or join one with a Freecord invitation.')}</p><div class="actions">${action('new', 'Create community', 'Plus', '', 'primary')}${action('join', 'Join with code', 'UserPlus')}${action('directory','Find by key','Compass')+action('claim','Check application','KeyRound')+(native&&!native.vaultCtx&&native.vaultToken?action('unlock','Unlock identity','KeyRound'):'')+(native?action('recover','Use recovery phrase','KeyRound')+action('restore','Open identity file','KeyRound'):'')+action('reload', 'Retry', 'RefreshCw')}</div>${rooms.map((r) => action('room', r.name, 'Orbit', r.owner_key)).join('')}</div>`;
}
async function refresh(force = false) {
  if (!room) return;
  if (refreshing) {
    if (!force) return;
    await refreshing.catch(() => {});
    return refresh(true);
  }
  const before = room;
  refreshing = (async () => {
    const raw = await api('snapshot', {}, !force);
    if (room !== before) return;
    if (!online && m) notice('Peer connected');
    online = true;
    lastSnapshot = Date.now();
    if (!raw) {
      if ($('#status')) $('#status').textContent = 'Freenet · ' + session.mode;
      if (voice.sid) voice.update(m, local.blocked);
      return;
    }
    const prev = m;
    m = build(raw, prev?.space || get('layout.' + room, null));
    etag = raw.tag;
    if (m.space.v !== prev?.space.v) set('layout.' + room, m.space);
    if (isDM() ? !m.byKey.has(dest.slice(1)) : !m.space.channels.some((c) => c.id === dest))
      dest = 'general';
    if (prev && pref.alerts && document.hidden && window.Notification?.permission === 'granted') {
      const old = new Set([...prev.posts, ...prev.dms].map((x) => x.id));
      const latest = posts()
        .filter((p) => p.key !== m.self && !old.has(p.id) && !local.mute.includes(p.channel))
        .at(-1);
      if (latest)
        new Notification('Freecord · ' + nick(m, latest.key), {
          body: pref.private ? 'New message' : latest.text.slice(0, 120),
        });
    }
    if (!document.hidden) {
      const now = Date.now();
      for (const c of m.space.channels) local.read[c.id] ??= now;
      for (const person of m.members) local.read['@' + person.verifying_key] ??= now;
      local.read[dest] = now;
    }
    save();
    root.classList.remove('splash');
    render();
    if (voice.sid) voice.update(m, local.blocked);
  })();
  try {
    await refreshing;
  } catch (e) {
    online = false;
    if (m) {
      $('#status').textContent = 'Peer unavailable';
      if (force) throw e;
    } else throw e;
  } finally {
    refreshing = null;
  }
}

async function write(op, p = {}) {
  const out = await api(op, p);
  try {
    await refresh(true);
  } catch (e) {
    error('Action sent. Refresh failed · ' + e.message);
  }
  return out;
}
async function manifest(log, fn) {
  if (!m.admin) throw Error('Owner only');
  const s = structuredClone(m.space);
  fn(s);
  s.v++;
  s.log = log;
  const text = pack(s);
  fits(text);
  await write('send', { text });
}
function fits(s) {
  const bytes = new TextEncoder().encode(s).length;
  if (bytes > Math.min(62000, m.config.max_message_size - 80))
    throw Error('Message exceeds the room limit. Shorten it or use a smaller file.');
}
function unread(id) {
  return posts().filter(
    (p) =>
      p.key !== m.self &&
      p.channel === id &&
      id !== dest &&
      !local.mute.includes(id) &&
      local.read[id] &&
      Date.parse(p.timestamp) > local.read[id],
  ).length;
}
function selectDest(id, rootId = '') {
  if (!m) return;
  if (record) {
    record.cancelled = true;
    record.stop();
  }
  reset();
  dest = id;
  thread = rootId;
  mode = isDM() ? 'dm' : 'chat';
  local.read[id] = Date.now();
  local.dest = id;
  save();
  draft.value = get(draftKey(), '');
  autosize();
  root.classList.remove('show-side', 'show-people');
  render();
  draft.focus();
}
const link = (p) => '#' + [room, p.channel, p.id].join('/');
const item = (c) => {
  const n = unread(c.id);
  const live = [...m.sessions.values()].filter(
    (s) => s.c === c.id && Math.abs(Date.now() - s.at) < 90000,
  );
  return `<div class="channel ${dest === c.id ? 'active' : ''}"><button data-act="channel" data-id="${esc(c.id)}">${I(cIcon(c.type), 18)}<span>${esc(c.name)}</span>${n ? '<b>' + n + '</b>' : local.mute.includes(c.id) ? I('BellOff', 14) : ''}</button>${m.admin ? btn('change-channel', 'Settings', 'Edit channel', c.id, '', 15) : ''}</div>${live.map((s) => '<small class="live">' + (s.hand ? '✋ ' : '● ') + esc(nick(m, s.key)) + '</small>').join('')}`;
};
function member(k) {
  const bio = m.statuses.get(k);
  const active=m.presence.some(x=>x.who===k&&x.status==='Online'&&Math.abs(Date.now()-Date.parse(x.at))<95000)

  return `<div class="person">${avatar(m, k, 36)}<button class="name" data-act="person" data-id="${esc(k)}"><strong style="color:${hue(m, k)}">${esc(nick(m, k))}${k === m.owner ? I('Crown', 14) : ''}</strong><small>${active?"● Online · ":""}${esc(bio?.bio || bio?.status || m.byKey.get(k)?.member_id)}</small></button></div>`;
}
function nav() {
  const c = current(),
    dm = mode === 'dm' || isDM();
  const group = [...new Set(m.space.channels.map((x) => x.group))];
  const r = rooms.find((x) => x.owner_key === room);
  const name = m.space.name || r?.name || 'Community';
  const others = m.members.filter((x) => x.verifying_key !== m.self);
  $('#rail').innerHTML =
    `<button data-act="dm-list" title="Direct messages" aria-label="Direct messages" class="brand"><img src="/logo.svg" width="42"></button><hr>${rooms.map((r, i) => `<button class="server ${room === r.owner_key ? 'chosen' : ''}" style="--h:${[265, 160, 24, 212, 339][i % 5]}" title="${esc(r.name)}" aria-label="${esc(r.name)}" data-id="${r.owner_key}" data-act="room">${I({ ['Orbit Studio']: 'Orbit', 'Dev Garden': 'Leaf', 'Night Shift': 'Moon' }[r.name] || ['Orbit', 'Leaf', 'Moon', 'Code2', 'Rocket'][i % 5], 24)}</button>`).join('')}${btn('add-room', 'Plus', 'Add a community', '', 'server add', 23)}<div class="spacer"></div>${btn('about', 'Network', 'Peer details', '', 'peer', 21)}`;
  $('#side').innerHTML =
    `<div class="brandline"><b>Freecord</b>${btn('inbox', 'Inbox', 'Inbox') + btn('prefs', 'Settings', 'Preferences')}</div>
 <div class="navscroll"><button class="hero" data-act="manage"><span>${esc(name)} ${I('ChevronDown', 18)}</span></button>
 ${native?action('backup','Save identity before closing','KeyRound','','wide'):''}
 <div class="shorts">${action('invite', 'Invite people', 'UserRoundPlus') + action('dm-list', dm ? 'Channels' : 'Direct messages', dm ? 'Hash' : 'MessageCircle') + action('events', 'Events', 'CalendarDays')}</div>
 ${
   dm
     ? `<div class="cap">Direct messages</div>${action('friends', 'Friends & requests', 'Users', '', 'wide') + action('group', 'New private group', 'UserPlus', '', 'wide')}${others.map((x) => `<button class="wide ${dest === '@' + x.verifying_key ? 'active' : ''}" data-act="dm" data-id="${x.verifying_key}">${I('AtSign', 16)}${esc(nick(m, x.verifying_key))} ${unread('@' + x.verifying_key) || ''}</button>`).join('')}`
     : group
         .map(
           (g) =>
             `<div class="cap"><button data-act="fold" data-id="${esc(g)}">${I(local.fold?.includes(g) ? 'ChevronRight' : 'ChevronDown', 13)}${esc(g)}</button>${m.admin ? btn('new-channel', 'Plus', 'Add channel', g, '', 16) : ''}</div>${
               local.fold?.includes(g)
                 ? ''
                 : m.space.channels
                     .filter((c) => c.group === g)
                     .map(item)
                     .join('')
             }`,
         )
         .join('')
 }
 </div>
 <button class="status" data-act="about">${I('Network', 15)}<span id="status">${online ? 'Freenet · ' + esc(session.mode) : 'Disconnected'}</span>${I(m.config.privacy_mode === 'Private' ? 'Lock' : 'Globe', 13)}</button>
 <div class="me">${avatar(m, m.self, 35)}<button class="name" data-act="profile"><strong>${esc(nick(m, m.self))}</strong><small>${esc(m.statuses.get(m.self)?.status || 'My profile')}</small></button>${btn('profile', 'SlidersHorizontal', 'Edit profile')}</div>`;
  $('#top').innerHTML =
    `${btn('mobile', 'Menu', 'Channels', '', 'mobile')}<div class="title">${I(cIcon(c.type), 23)}<h2>${esc(c.name)}</h2></div><span class="topic">${esc(c.topic)}</span><div class="toolbar">
 ${btn('mute', local.mute.includes(dest) ? 'BellOff' : 'Bell', 'Channel notifications') + btn('pins', 'Pin', 'Pinned messages') + btn('saved', 'Bookmark', 'Saved messages') + btn('people', 'Users', 'Members', '', 'members-btn')}
 <button class="search" data-act="search">${I('Search', 16)}<span>Search</span><kbd>⌘ K</kbd></button>${btn('manage', 'Ellipsis', 'Community menu')}</div>`;
  const nonowners = m.members.filter((x) => x.verifying_key !== m.owner);
  const sections = [
    ['Owner', m.members.filter((x) => x.verifying_key === m.owner)],
    ...m.space.roles.map((r) => [r.name, nonowners.filter((x) => role(m, x.verifying_key) === r)]),
    ['Members', nonowners.filter((x) => !role(m, x.verifying_key))],
  ];
  $('#people').innerHTML =
    `<header><h3>Members <span>${m.members.length}</span></h3>${btn('invite', 'UserPlus', 'Create invite')}</header><div class="roster">${sections
      .filter(([, xs]) => xs.length)
      .map(
        ([n, xs]) =>
          `<div class="cap">${esc(n)} · ${xs.length}</div>${xs.map((x) => member(x.verifying_key)).join('')}`,
      )
      .join('')}</div>`;
  document.title = c.name + ' · ' + name + ' · Freecord';
}
function bubble(p) {
  const id = esc(p.id),
    name = nick(m, p.key),
    ref = p.reply_to,
    rr = ref && m.byMessage.get(ref.message_id),
    self = p.key === m.self;
  const count = m.posts.filter((x) => x.root === p.id).length;
  const reactions = Object.entries(p.reactions || {})
    .map(
      ([e, n]) =>
        `<button data-act="react" data-id="${id}" data-emoji="${esc(e)}" class="reaction ${p.reactors?.[e]?.includes(m.me.member_id) ? 'mine' : ''}">${esc(e)} <span>${esc(n)}</span></button>`,
    )
    .join('');
  return `<article id="p${id}" class="post ${m.space.pins.includes(p.id) ? 'pinned' : ''}">${ref ? `<button data-act="jump" data-id="${esc(ref.message_id)}" class="quote">${I('Reply', 13)}<b>${esc(rr ? nick(m, rr.key) : ref.author)}</b> ${esc(rr && !local.blocked.includes(rr.key) ? rr.text.slice(0, 90) : 'Original unavailable')}</button>` : ''}
 <div class="body">${avatar(m, p.key)}<div class="bodytext">
 <div class="by"><button data-act="person" data-id="${esc(p.key)}" style="color:${hue(m, p.key)}">${esc(name)}</button>${p.key === m.owner ? I('Crown', 14) : ''}<time title="${esc(new Date(p.timestamp).toLocaleString())}">${time(p.timestamp)}</time>${p.edited ? '<small>edited</small>' : ''}${m.space.pins.includes(p.id) ? I('Pin', 13) : ''}${local.saved.includes(p.id) ? I('Bookmark', 14) : ''}</div>
 <div class="content">${rich(p.text, m)}</div>${media(p)}${poll({ ...p, self: m.self })}
 ${p.invite ? action('accept-dm', 'Accept invitation', 'UserPlus', id) : ''}
 ${reactions ? '<div class="reactions">' + reactions + btn('react-picker', 'SmilePlus', 'Add reaction', p.id, '', 15) + '</div>' : ''}
 ${!thread && (count || current().type === 'forum') ? action('thread', count ? count + ' replies' : 'Start discussion', 'MessagesSquare', p.id, 'thread') : ''}
 </div></div>
 <div class="tools">${!p.dm ? btn('react-picker', 'SmilePlus', 'React', p.id) + btn('reply', 'Reply', 'Reply', p.id) + btn('thread', 'MessagesSquare', 'Thread', p.id) : ''}${btn('post-menu', 'Ellipsis', 'Message actions', p.id)}</div></article>`;
}
function render() {
  if (!m) return;
  const bottom = chat.scrollHeight - chat.clientHeight - chat.scrollTop < 70,
    y = chat.scrollTop,
    sy = $('.navscroll')?.scrollTop || 0,
    py = $('.roster')?.scrollTop || 0;
  nav();
  $('.navscroll').scrollTop = sy;
  $('.roster').scrollTop = py;
  const c = current(),
    call = ['voice', 'stage'].includes(c.type);
  const list = posts().filter(
    (p) => !p.join && p.channel === dest && (thread ? p.id === thread || p.root === thread : !p.root),
  );
  let last = '';
  const intro = thread
    ? `<div class="ribbon">${action('back', 'Back to ' + c.name, 'ArrowLeft')} Thread</div>`
    : call
      ? `<div class="join">${I(cIcon(c.type), 26)}<h3>${esc(c.name)}</h3>${voice.sid && voice.c === dest ? action('hangup', 'Disconnect', 'PhoneOff', '', 'danger') : action('voice', c.type === 'stage' && !m.admin && !role(m, m.self)?.speak ? 'Listen' : 'Join voice', 'Headphones', c.id, 'primary')}</div>`
      : '';
  chat.innerHTML =
    intro +
    (list.length
      ? list
          .map((p) => {
            const today = day(p.timestamp),
              sep =
                last === today
                  ? ''
                  : `<div class="date"><span>${today === day(Date.now()) ? 'Today' : today}</span></div>`;
            last = today;
            return sep + bubble(p);
          })
          .join('')
      : empty(cIcon(c.type), 'Welcome to ' + c.name, c.topic));
  if (scroll || bottom) chat.scrollTop = chat.scrollHeight;
  else chat.scrollTop = y;
  scroll = false;
  composer();
  panel();
}
function composer() {
  const c = current(),
    locked = !isDM() && !canPost(m.space, c, m.self, m.owner);
  const context = reply
    ? 'Replying to ' + nick(m, recordOf(reply)?.key)
    : edit
      ? 'Editing message'
      : file
        ? file.name
        : record
          ? 'Recording a voice note…'
          : locked
            ? 'Posting restricted in this channel'
            : '';
  $('#context').innerHTML = context
    ? `<div class="row">${esc(context)} ${locked ? '' : btn('cancel', 'X', 'Cancel')}</div>`
    : '';
  draft.placeholder = locked
    ? 'Read only'
    : thread
      ? 'Reply in thread'
      : isDM()
        ? 'Message @' + c.name
        : c.type === 'forum'
          ? 'Start a discussion'
          : 'Message #' + c.name;
  draft.disabled = locked;
  $('#write')
    .querySelectorAll('button')
    .forEach((b) => {
      const op = b.dataset.act;
      b.innerHTML = I(
        { add: 'CirclePlus', send: 'Send', emoji: 'Smile', record: record ? 'CircleStop' : 'Mic' }[
          op
        ],
        op === 'add' ? 22 : 19,
      );
      b.disabled = locked;
    });
}
function panel() {
  const el = $('#panel');
  if (!drawer) {
    el.innerHTML = '';
    return;
  }
  const label = {
    pins: 'Pinned messages',
    saved: 'Saved messages',
    events: 'Events',
    search: 'Search',
    inbox: 'Inbox',
  }[drawer];
  const focus = el.contains(document.activeElement);
  el.innerHTML = `<header><h3>${label}</h3>${btn('close-drawer', 'X', 'Close panel')}</header>${drawer === 'search' ? '<input aria-label="Search messages" placeholder="Text, from:name, in:channel, has:file" value="' + esc(search) + '">' : ''}<div class="results"></div>`;
  const box = el.querySelector('input');
  if (box) {
    box.oninput = () => {
      search = box.value;
      results();
    };
    if (focus) box.focus();
  }
  results();
}
function results() {
  const q = search.toLowerCase().trim().split(/\s+/);
  const a = posts().filter((p) =>
    drawer === 'pins'
      ? m.space.pins.includes(p.id)
      : drawer === 'saved'
        ? local.saved.includes(p.id)
        : drawer === 'events'
          ? p.event
          : drawer === 'inbox'
            ? p.dm || p.text.includes('@' + nick(m, m.self))
            : q.every((t) =>
                t.startsWith('in:')
                  ? m.space.channels.find((c) => c.id === p.channel)?.name.toLowerCase() ===
                    t.slice(3)
                  : t.startsWith('from:')
                    ? nick(m, p.key).toLowerCase().includes(t.slice(5))
                    : t === 'has:file'
                      ? p.file || p.art
                      : p.text.toLowerCase().includes(t),
              ),
  );
  $('#panel .results').innerHTML =
    (drawer === 'events' ? action('event', 'Schedule an event', 'Calendar', '', 'wide') : '') +
      a
        .sort((x, y) =>
          drawer === 'events' ? x.event - y.event : Date.parse(y.timestamp) - Date.parse(x.timestamp),
        )
        .map(
          (p) =>
            `<button data-act="jump" data-id="${esc(p.id)}"><strong>${esc(nick(m, p.key))}</strong><small>${esc(p.event ? new Date(p.event).toLocaleString() : day(p.timestamp))}</small><span>${esc(p.text.slice(0, 160) || p.file?.name)}</span></button>`,
        )
        .join('') || empty('Inbox', 'Nothing here yet');
}

function toggle(list, k) {
  const i = list.indexOf(k);
  if (i === -1) list.push(k);
  else list.splice(i, 1);
}
const idOf = () => crypto.randomUUID().slice(0, 12);
function channelForm(existing, group) {
  const c = existing || {
    id: idOf(),
    type: 'text',
    name: '',
    group: group || 'Community',
    topic: '',
  };
  dialog(
    existing ? 'Edit channel' : 'Create channel',
    input('Name', 'name', c.name, 32) +
      input('Category', 'group', c.group, 30) +
      input('Topic', 'topic', c.topic, 150, 'text', false) +
      (c.id === 'general'
        ? ''
        : select(
            'Channel type',
            'type',
            ['text', 'forum', 'voice', 'stage', 'announcement'].map((t) => [t, t]),
            c.type,
          )) +
      select(
        'Slow mode in Freecord',
        'slow',
        [
          ['0', 'Off'],
          ['5', '5 seconds'],
          ['30', '30 seconds'],
          ['300', '5 minutes'],
        ],
        c.slow,
      ) +
      select(
        'Who can post in Freecord',
        'write',
        [['', 'All eligible members'], ...m.space.roles.map((r) => [r.id, r.name])],
        c.write,
      ) +
      (c.id==='general'?'':select('Who can decrypt new messages','read',[['','Community'],...m.space.roles.map(r=>[r.id,r.name])],c.read))+
      '<small>Restricted channels use a separate key. Changes apply to future messages. Channel names and roles are visible within the community.</small>' +
      (existing?action('page','Add a history page','Plus',c.id):'')+
      (existing && c.id !== 'general'
        ? action('remove-channel', 'Remove channel', 'Trash2', c.id, 'danger')
        : ''),
    async (v) => {
      await manifest('Updated channel ' + v.name, (s) => {
        s.channels = s.channels.filter((x) => x.id !== c.id);
        s.channels.splice(existing ? m.space.channels.indexOf(c) : s.channels.length, 0, {
          ...c,
          ...v,
        });
      });
      selectDest(c.id);
    },
  );
}
function manage() {
  const cmds = [
    ...(native?[['backup','Save encrypted identity file','KeyRound']]:[]),
    ...(m.admin?[['reports','Member reports','ShieldCheck']]:[]),
    ...(m.admin||m.space.deputies?.includes(m.self)?[['moderation','Moderation queue','EyeOff']]:[]),
    ['directory','Find community by key','Compass'],['claim','Check application','KeyRound'],
    ['game','Play rock, paper, scissors','Gamepad2'],
    ['contracts','Contract instances','Network'],
    ...(m.admin?[['invite', 'Invite people', 'UserPlus'],['requests','Member applications','UserPlus']]:[]),
    ['profile', 'Edit my profile', 'CircleUserRound'],
    ['rules', 'Community rules', 'BookOpen'],
    ['about', 'Peer and room details', 'Network'],
    ['audit', 'Community changes', 'History'],
    ['read-all', 'Mark all as read', 'CheckCheck'],
    ['export', 'Export visible messages', 'Download'],
  ];
  if (m.admin)
    cmds.splice(
      1,
      0,
      ['new-channel', 'Create channel', 'Plus'],
      ['change-channel', 'Edit current channel', 'Settings', isDM() ? 'general' : dest],
      ['settings', 'Community settings', 'SlidersHorizontal'],
      ['roles', 'Roles & moderation', 'ShieldCheck'],
      ['stickers', 'Custom emoji', 'SmilePlus'],
    );
  else cmds.push(['leave', 'Leave community', 'LogOut', '', 'danger']);
  dialog(m.space.name || 'Community', iconList(cmds));
}
function person(id) {
  if (id === m.self) return profile();
  const p = m.byKey.get(id);
  if (!p) return notice('Member is no longer here');
  const f = m.friends.get(id),
    blocked = local.blocked.includes(id);
  const list = [
    ['dm', 'Direct message', 'MessageCircle', id],
    [
      'friend',
      f?.sent ? 'Withdraw friendship' : f?.received ? 'Accept friend request' : 'Send friend request',
      'Heart',
      id,
    ],
    ['block', blocked ? 'Unblock' : 'Block locally', 'Ban', id],
    ['copy-key', 'Copy full verifying key', 'KeyRound', id],
  ];
  if (rooms.length > 1) list.push(['share-room', 'Send invitation via DM', 'UserPlus', id]);
  if (m.admin) {
    list.push(
      ['assign', 'Assign role', 'Shield', id],
      ['timeout', 'Set or clear timeout', 'Timer', id],
      p.deputized_by?.includes(m.me.member_id)
        ? ['revoke-deputy', 'Revoke deputy', 'UserMinus', id]
        : ['deputize', 'Grant deputy', 'ShieldCheck', id],
    );
  }
  if (m.admin && id !== m.owner) list.push(['ban', 'Ban from Freecord room', 'Ban', id, 'danger']);
  dialog(
    nick(m, id),
    `<small>${esc(p.member_id)} · ${esc(m.statuses.get(id)?.status || 'Member')}</small><p>${esc(m.statuses.get(id)?.bio)}</p><code>${esc(id)}</code>` +
      iconList(list),
  );
}
function profile() {
  const p = m.statuses.get(m.self);
  dialog(
    'My profile',
    `<div class="faces">${color.map((_, i) => `<label><input type="radio" name="avatar" value="${i}" ${(p?.avatar || 0) === i ? 'checked' : ''}>${face(i)}</label>`).join('')}</div>` +
      input('Nickname', 'nick', nick(m, m.self), 30) +
      input('About me', 'bio', p?.bio, 100, 'text', false) +
      select(
        'Status shared with this room',
        'status',
        ['Available', 'Away', 'Busy', 'Invisible'].map((t) => [t, t]),
        p?.status,
      ) +
      '<small>Saved as a Freecord profile message visible to members. Status is manual.</small>',
    async (v) => {
      if (v.nick !== nick(m, m.self)) await api('nick', { nick: v.nick });
      await write('send', {
        text: pack({ k: 'profile', bio: v.bio, status: v.status, avatar: Number(v.avatar) }),
      });
    },
  );
}
function messageMenu(id) {
  const p = recordOf(id);
  if (!p) return;
  const cmds = [
    ['save', local.saved.includes(id) ? 'Remove bookmark' : 'Save message', 'Bookmark', id],
    ['copy', 'Copy text', 'Copy', id],
    ['link', 'Copy local link', 'Link', id],
  ];
  if (!p.dm) {
    cmds.unshift(
      ['reply', 'Reply', 'Reply', id],
      ['thread', 'Open thread', 'MessagesSquare', p.root || id],
      ['react-picker', 'React', 'SmilePlus', id],
    );
    if (m.admin) cmds.push(['pin', m.space.pins.includes(id) ? 'Unpin' : 'Pin message', 'Pin', id]);
    if(p.key!==m.self && !m.admin)cmds.push(['report','Report privately to owner','Shield',id])
    if(p.key!==m.owner && m.space.deputies?.includes(m.self))cmds.push(['mod-hide','Hide as deputy','EyeOff',id])
    if (p.key === m.self)
      cmds.push(['edit', 'Edit', 'Pencil', id], ['delete', 'Delete', 'Trash2', id, 'danger']);
    else if (m.admin) cmds.push(['hide', 'Hide in Freecord', 'EyeOff', id, 'danger']);
  } else if (p.key !== m.self) cmds.push(['purge', 'Purge incoming DM', 'Trash2', id, 'danger']);
  dialog('Message', iconList(cmds));
}
function picker(id) {
  dialog(
    id ? 'Add a reaction' : 'Emoji',
    `<div class="emoji">${emoji.map((x) => `<button data-act="${id ? 'react' : 'insert'}" data-id="${esc(id)}" data-emoji="${x}">${x}</button>`).join('')}</div>` +
      (id
        ? ''
        : m.space.emotes.map((e) => action('emote', ':' + e.name + ':', 'Smile', e.name)).join('')),
  );
}
function insert(s) {
  draft.setRangeText(s, draft.selectionStart, draft.selectionEnd, 'end');
  draft.focus();
  autosize();
  set(draftKey(), draft.value);
}
function autosize() {
  draft.style.height = 'auto';
  draft.style.height = Math.min(145, draft.scrollHeight) + 'px';
}
function go(id) {
  const p = recordOf(id);
  if (!p) return notice('Message outside current history');
  selectDest(p.channel, p.root || '');
  const el = document.getElementById('p' + p.id);
  el?.scrollIntoView({ block: 'center' });
  el?.classList.add('flash');
}
async function copy(t) {
  try{await navigator.clipboard.writeText(t);notice('Copied')}
  catch{dialog('Copy manually',area('Select and copy','manual',t,20000));modal.querySelector('textarea').select()}
}
async function sendPost(extra) {
  const c = current();
  if (!isDM() && !canPost(m.space, c, m.self, m.owner)) throw Error('Restricted channel');
  if (!m.admin && !isDM() && !edit && c.slow) {
    const last = m.posts.filter((p) => p.key === m.self && p.channel === dest).at(-1);
    const wait = Math.ceil((Date.parse(last?.timestamp) + Number(c.slow) * 1000 - Date.now()) / 1000);
    if (wait > 0) throw Error('Slow mode · wait ' + wait + ' seconds');
  }
  if (
    !m.admin &&
    !isDM() &&
    m.space.words.some((w) => extra.text.toLowerCase().includes(w.toLowerCase()))
  )
    throw Error('Filtered word. Review community rules.');
  const obj = { k: 'post', c: dest, root: thread || undefined, ...extra };
  if (obj.file?.url && !isDM() && pack(obj).length > 54000) {
    const destination = room,
      source = obj.file;
    const size = Math.min(54000, m.config.max_message_size - 250);
    if (size < 1 || source.url.length > size * 16) throw Error('File too large for this room.');
    const parts = [];
    for (let i = 0; i < source.url.length; i += size) {
      if (room !== destination) throw Error('Community changed. Upload stopped.');
      notice('Sending file · ' + (parts.length + 1) + ' / ' + Math.ceil(source.url.length / size));
      const res = await api('send', {
        room: destination,
        text: pack({ k: 'part', c:obj.c, data: source.url.slice(i, i + size) }),
      });
      parts.push(res.message_id);
    }
    if (room !== destination || dest !== obj.c)
      throw Error('Channel changed. Reselect the file to retry.');
    obj.file = { name: source.name, parts };
  }
  const text = pack(obj);
  fits(text);
  if (isDM()) await api('dm', { text, target: dest.slice(1) });
  else if (edit) await api('edit', { id: edit, text });
  else if (reply) await api('reply', { id: reply, text });
  else await api('send', { text });
}
async function send() {
  if (record) {
    record.stop();
    return;
  }
  if (working || draft.disabled || (!draft.value.trim() && !file)) return;
  let text = draft.value.trim();
  if (!edit && !file && /^\/(poll|event|help|invite|nick|search)$/.test(text)) {
    draft.value = '';
    set(draftKey(), '');
    return handle(text.slice(1) === 'nick' ? 'profile' : text.slice(1));
  }
  if (/^\/roll\b/.test(text)) text = '🎲 Rolled **' + (1 + Math.floor(Math.random() * 6)) + '**';
  if (text.startsWith('/me ')) text = '*' + nick(m, m.self) + ' ' + text.slice(4) + '*';
  const d = draftKey(),
    before = draft.value;
  working = true;
  $('#write [data-act=send]').disabled = true;
  $('#write [data-act=send]').innerHTML = I('Clock', 18);
  try {
    await sendPost(edit ? { ...recordOf(edit).data, text } : { text, file: file || undefined });
    if (d === draftKey()) {
      if (before === draft.value) {
        draft.value = '';
        set(d, '');
      }
      edit = reply = '';
      file = null;
      scroll = true;
      autosize();
      composer();
    }
    await refresh(true);
  } finally {
    working = false;
    if (m) composer();
  }
}
async function encodeFile(f, limit) {
  let blob = f;
  if (f.type.startsWith('image/') && f.size > limit && f.type !== 'image/svg+xml') {
    const bmp = await createImageBitmap(f);
    const canvas = document.createElement('canvas');
    for (let width = 950; width > 64; width = Math.floor(width * 0.7)) {
      const ratio = Math.min(1, width / Math.max(bmp.width, bmp.height));
      canvas.width = bmp.width * ratio;
      canvas.height = bmp.height * ratio;
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      blob = await new Promise((ok) => canvas.toBlob(ok, 'image/webp', 0.78));
      if (blob.size <= limit) break;
    }
    bmp.close();
  }
  if (blob.size > limit)
    throw Error('File too large. Maximum ' + Math.floor(limit / 1024) + ' KiB after compression.');
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
  const name = f.name || 'Voice message.webm';
  const fixed = url.replace(/;codecs=[^;]+;/, ';');
  return (
    attachment({ name, url: fixed }) || {
      name,
      url: 'data:application/octet-stream;base64,' + url.split(',')[1],
    }
  );
}
async function attach(f) {
  const key = draftKey();
  const result = await encodeFile(
    f,
    Math.max(
      64,
      Math.min(
        isDM() ? 8000 : 524288,
        Math.floor((m.config.max_message_size - 300) * (isDM() ? 0.7 : 10)),
      ),
    ),
  );
  if (key !== draftKey()) return;
  file = result;
  composer();
}
async function voiceNote() {
  if (record) {
    record.stop();
    return;
  }
  if(native)throw Error('Use the local media client to record audio.')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const format = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((x) =>
    MediaRecorder.isTypeSupported(x),
  );
  try {
    const chunks = [],
      d = draftKey();
    const recorder = (record = new MediaRecorder(stream, {
      mimeType: format,
      audioBitsPerSecond: 16000,
    }));
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      clearTimeout(recordTimer);
      record = null;
      composer();
      if (!recorder.cancelled && d === draftKey())
        attach(new Blob(chunks, { type: recorder.mimeType })).catch(error);
    };
    recorder.start();
    recordTimer = setTimeout(() => recorder.stop(), isDM() ? 2600 : 15000);
    composer();
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw e;
  }
}
async function handle(op, id = '', el = null) {
  if (
    working &&
    [
      'room',
      'channel',
      'edit',
      'send',
      'upload',
      'reply',
      'add-room',
      'dm',
      'leave',
      'new',
      'join',
    ].includes(op)
  )
    return;
  if (modal.open && !['reveal', 'copy-key'].includes(op)) close();
  if (op === 'close') return;
  if(op==='unlock'&&native){
    if(native.vaultToken&&!native.vaultSalt)return native.openAutoVault(native.vaultToken).then(()=>boot())
    return dialog('Identity needs restore','<p>This link uses an older vault format that cannot be opened automatically. Use <b>Open identity file</b> with your backup file.</p>')
  }
  if(op==='backup'&&native)return showBackup()
  if(op==='recover'&&native)return dialog('Restore from recovery phrase',
    area('Recovery phrase · 24 words','phrase','',1000)+
    '<small>Your identity is restored from your encrypted vault on Freenet. Never share these words.</small>',
    async v=>{
      const {vaultToken}=await deriveRecovery(v.phrase)
      await native.openAutoVault(vaultToken)
      await boot()
    },'Restore')
 if(op==='restore'&&native)return dialog('Open identity file',
   '<input required name="vault" type="file">'+
   area('Recovery phrase · 24 words (for v4 backups)','phrase','',1000,false)+
   '<small>Version 3 backups migrate automatically; new v4 backups also need their recovery phrase.</small>',
   async v=>{
   const text=await v.vault.text(),d=JSON.parse(text)
   const out=await restore(text,v.phrase)
   const entries=Object.entries(out)
   if(!entries.length||!entries.every(([k,u])=>/^[A-Za-z0-9_-]{43}$/.test(k)&&typeof u.seed==='string'))throw Error('Invalid identity file')
   const legacy=d?.v===3
   const phrase=legacy?generateRecoveryPhrase():validateRecoveryPhrase(v.phrase)
   const {vaultToken}=await deriveRecovery(phrase)
   const merged={...native.users,...out}
   if(!legacy){
     try{await native.openAutoVault(vaultToken)}catch{
       native.users=merged
       await native.createAutoVault(vaultToken)
       await boot()
       return
     }
     for(const [k,u] of entries)native.users[k]=u
     native.persist()
   }else{
     native.users=merged
     await native.createAutoVault(vaultToken)
   }
   await boot()
   if(legacy)await showBackup(phrase)
 },'Open')
 if(op==='claim')return dialog('Check application',area('Private receipt','receipt','',2048),async v=>{
   const out=await api('claim',{receipt:v.receipt})
   const created=native&&!native.vaultCtx
   const phrase=created?await newRecoveryIdentity():''
   await boot(out.room)
   if(created)await showBackup(phrase)
   else if(native)notice('Identity encrypted in your contract vault.')
 },'Check and join')
 if(op==='directory')return dialog('Find community',input('Community owner key','owner','',48),async v=>{
   const result=await api('lookup',{owner:v.owner})
   if(!result.open)return dialog(result.name,'<p>'+esc(result.description)+'</p><small>Applications closed.</small>')
   dialog(result.name,'<p>'+esc(result.description)+'</p>'+input('Your nickname','nick')+area('Why do you want to join? Sent privately to the owner.','note','',320),async x=>{
   const {receipt}=await api('apply',{owner:v.owner,...x})
   dialog('Save your private receipt',area('Anyone holding this can claim your membership','code',receipt,2048)+'<small>Keep this secret. Use Check application with this receipt after approval.</small>'+action('copy-key','Copy receipt','Copy',receipt))},'Apply')
 },'Look up')
 if (op === 'reload') return boot();
  if (op === 'add-room')
    return dialog(
      'Add community',
      iconList([
        ['new', 'Create a community', 'Plus'],
        ['join', 'Join with invite code', 'UserPlus'],
      ]),
    );
  if (op === 'new' || op === 'join') {
    const invite = op === 'join' ? pendingInvite : '';
    pendingInvite = '';
    return dialog(
      op === 'new' ? 'Create community' : 'Join community',
      input('Your nickname', 'nick', m ? nick(m, m.self) : '', 25) +
        (op === 'new'
          ? input('Community name', 'name') +
            check('Public room · anyone with the key may read', 'public') +
            '<small>Encrypted by default. Each community is a Freecord room.</small>'
          : area('Portable Freecord invite code', 'code', invite, 20000)),
      async (v) => {
        const submitBtn = modal.querySelector('[type=submit]');
        const bar = Object.assign(document.createElement('div'), { className: 'progress', role: 'status' });
        bar.innerHTML = '<progress max="1" value="0"></progress><span></span>';
        const step = (done, total) => {
          if (!working || !bar.isConnected) return;
          bar.firstChild.max = total || 1;
          bar.firstChild.value = done;
          bar.lastChild.textContent = !done
            ? 'Contacting Freenet… this can take up to a minute.'
            : done >= total
              ? 'Almost done…'
              : `Setting up your community · ${done} of ${total}`;
          if (submitBtn) submitBtn.textContent = done >= total ? 'Finishing…' : 'Creating…';
        };
        if (op === 'new') {
          modal.querySelector('.form').append(bar);
          step(0, 1);
        } else if (submitBtn) submitBtn.textContent = 'Joining…';
        const out = await api(op === 'new' ? 'create' : 'accept', {
          ...v,
          public: !!v.public,
          progress: step,
        });
        const created=native&&!native.vaultCtx
        const phrase=created?await newRecoveryIdentity():''
        await boot(out.room);
        if (out.warning) error(out.warning);
        if(created)await showBackup(phrase)
        else if(native)notice(native.vaultCtx?'Identity encrypted in your contract vault.':'Save your identity before closing · Community menu → Save encrypted identity file')
      },
      op === 'new' ? 'Create' : 'Join',
    );
  }
  if (op === 'room') {
    root.classList.remove('show-side');
    if (id === room) return selectDest('general');
    return boot(id);
  }
  if (!m) return;
  if(op==='contracts')return dialog('Native Freenet contracts',m.topics.map(t=>'<small>'+esc(t.kind)+' / '+esc(t.slot)+' · '+t.rows+' records · policy '+t.version+'</small><code>'+esc(t.key)+'</code>').join(''))
 if(op==='report')return dialog('Report a message',area('Reason · encrypted for the owner','note','',800),v=>write('report',{id,note:v.note}),'Send report')
 if(op==='reports')return dialog('Member reports',m.reports.map(r=>'<p><b>'+esc(nick(m,r.who))+'</b> · '+esc(r.note)+'</p>'+action('jump','View reported message','MessageCircle',r.message)).join('')||'<p>No reports.</p>')
 if(op==='moderation')return dialog('Deputy actions',m.moderation.map(r=>'<p>'+esc(nick(m,r.who))+' · '+esc(new Date(r.at).toLocaleString())+'</p><code>'+esc(r.message)+'</code>'+(r.who===m.self?action('mod-show','Undo hiding','Eye',r.message):'')).join('')||'<p>No hidden posts.</p>')
 if(op==='mod-hide'||op==='mod-show')return write('moderate',{id,hidden:op==='mod-hide'})
 if(op==='approve'||op==='decline')return write('decide',{target:id,allow:op==='approve'})
 if(op==='requests')return dialog('Applications',m.requests.map(v=>'<div><b>'+esc(v.name)+'</b><p>'+esc(v.note)+'</p>'+(v.decision==='pending'?action('approve','Approve','UserPlus',v.who)+action('decline','Decline','UserMinus',v.who):esc(v.decision))+'</div>').join('')||'<p>No applications yet. Enable applications in community settings.</p>')
 if(op==='game'){
   if(isDM())throw Error('Open a channel to play.')
   const moves=m.activity.filter(x=>x.c===dest&&['rock','paper','scissors'].includes(x.move))
   const mine=moves.find(x=>x.who===m.self)
   const verdict=other=>!mine?'':mine.move===other?'Draw':({rock:'scissors',scissors:'paper',paper:'rock'})[mine.move]===other?'You win':'You lose'
   return dialog('Rock, paper, scissors','<small>Open moves in this channel. Play again to change your move.</small>'+iconList(['rock','paper','scissors'].map(x=>['move',x,'Gamepad2',x]))+moves.map(x=>'<p>'+esc(nick(m,x.who))+' · '+esc(x.move)+' '+(x.who===m.self?'':verdict(x.move))+'</p>').join(''))
 }
 if(op==='move'){await write('move',{c:dest,move:id});return handle('game')}
 if (op === 'soundboard')
    return dialog(
      'Soundboard',
      '<small>Plays into the call, including when your microphone is muted.</small>' +
        iconList(['bell', 'drop', 'jingle', 'ping'].map((x) => ['tone', x, 'CirclePlay', x])),
    );
  if (op === 'tone') return voice.tone(id);
  if (['ptt', 'hand', 'mic', 'deaf', 'share', 'camera', 'hangup'].includes(op))
    return voice.control(op);
  if (['search', 'saved', 'events', 'pins', 'inbox', 'close-drawer'].includes(op)) {
    drawer = op === 'close-drawer' || op === drawer ? '' : op;
    search = '';
    panel();
    $('#panel input')?.focus();
    return;
  }
  if (op === 'mobile') return root.classList.toggle('show-side');
  if (op === 'close-side') return root.classList.remove('show-side', 'show-people');
  if (op === 'people')
    return root.classList.toggle(
      matchMedia('(max-width: 1100px)').matches ? 'show-people' : 'hide-people',
    );
  if (op === 'channel') return selectDest(id);
  if (op === 'dm') {
    if (local.blocked.includes(id)) throw Error('Unblock the member to chat.');
    return selectDest('@' + id);
  }
  if (op === 'dm-list') {
    if (mode === 'dm' || isDM()) return selectDest('general');
    mode = 'dm';
    nav();
    root.classList.add('show-side');
    return;
  }
  if (op === 'thread') return selectDest(dest, recordOf(id)?.root || id);
  if (op === 'back') return selectDest(dest);
  if (op === 'jump') return go(id);
  if (op === 'manage') return manage();
  if (op === 'profile') return profile();
  if (op === 'person') return person(id);
  if (op === 'post-menu') return messageMenu(id);
  if (op === 'new-channel') {
    if (m.space.channels.length >= 150) throw Error('Community channel limit reached.');
    return channelForm(null, id);
  }
  if (op === 'change-channel') return channelForm(m.space.channels.find((x) => x.id === id));
  if (op === 'remove-channel')
    return yes(
      'Remove channel',
      'Messages remain in Freecord history.',
      async () => {
        await manifest(
          'Removed a channel',
          (s) => (s.channels = s.channels.filter((x) => x.id !== id)),
        );
        selectDest('general');
      },
      'Remove',
    );
  if(op==='invite'&&!m.admin)return dialog('Community access','<p>Ask the owner to generate a signed invitation.</p>'+action('copy-key','Copy community key','Copy',room))
  if (op === 'invite') {
    const { code } = await api('invite');
    const link = inviteLink(code);
    return dialog(
      'Invite people',
      area('Freecord invite · reusable until revoked', 'code', code, 20000) +
        `<label>Invite link<input type="text" name="link" value="${esc(link)}" readonly></label>` +
        '<small>Share privately. The link opens Freecord with this invitation prefilled. Every recipient who joins creates their own member identity.</small>' +
        action('copy-invite-link', 'Copy invite link', 'Link', link, 'primary') +
        action('copy-invite', 'Copy code', 'Copy', code),
    );
  }
  if (op === 'leave')
    return yes(
      'Leave community',
      'This removes the local membership. Back up your identity first.',
      async () => {
        await api('leave');
        await boot();
      },
      'Leave',
    );
  if (op === 'rules')
    return dialog(
      'Community rules',
      `<p class="content">${esc(m.space.rules || 'No rules set.')}</p>`,
    );
  if (op === 'settings')
    return dialog(
      'Community settings',
      input('Name', 'name', m.space.name || rooms.find((x) => x.owner_key === room).name) +
        area('Rules', 'rules', m.space.rules, 1500, false) +
        check('Allow key lookup of this community','listed',m.space.listed)+check('Allow public applications','requests',m.space.openRequests)+input('Public description','description',m.space.description||'',180,'text',false)+
        input('Message bytes · 1000–64000', 'size', m.config.max_message_size, 5, 'number') +
        '<small>Listings are public. Applications are encrypted for the owner. The message size setting applies to this client.</small>',
      async (v) => {
        if(+v.size<1000||+v.size>64000)throw Error('Use 1,000 to 64,000 bytes')
        await manifest('Changed community settings', (s) => {
          s.listed=!!v.listed;s.openRequests=!!v.requests;s.description=v.description;s.size=+v.size;
          s.rules = v.rules;
          s.name = v.name;
        });
        rooms = await api('rooms');
        nav();
      },
    );
  if (op === 'roles')
    return dialog(
      'Roles & moderation',
      '<small>Contracts enforce signed membership, bans and channel posting access. Slow mode, filters and timeouts are client rules.</small>' +
        iconList([
          ['role', 'New role', 'Plus'],
          ...m.space.roles.map((r) => ['role', r.name, 'Shield', r.id]),
          ['filter', 'Word filter', 'ShieldAlert'],
          ['bans', 'Freecord bans', 'Ban'],
        ]) +
        '<small>Deputies can hide posts and publish announcements. Only the owner can ban members.</small>',
    );
  if (op === 'filter')
    return dialog(
      'Filtered words',
      area('One phrase per line', 'words', m.space.words.join('\n'), 512, false),
      (v) =>
        manifest(
          'Changed word filter',
          (s) =>
            (s.words = v.words
              .split('\n')
              .map((w) => w.trim())
              .filter(Boolean)),
        ),
    );
  if (op === 'role') {
    const r = m.space.roles.find((v) => v.id === id);
    return dialog(
      'Role',
      input('Name', 'name', r?.name, 25) +
        input('Display color', 'color', r?.color || '#ab91ff', 8, 'color') +
        check('Publish announcements', 'announce', r?.announce) +
        check('Speak on stage after joining', 'speak', r?.speak) +
        (r ? action('drop-role', 'Delete role', 'Trash2', id, 'danger') : ''),
      (v) =>
        manifest(
          'Updated ' + v.name,
          (s) =>
            (s.roles = [
              ...s.roles.filter((x) => x.id !== id),
              { id: id || idOf(), ...v, announce: !!v.announce, speak: !!v.speak },
            ]),
        ),
    );
  }
  if (op === 'drop-role')
    return manifest('Removed role', (s) => {
      s.roles = s.roles.filter((x) => x.id !== id);
      if(s.channels.some(c=>c.write===id||c.read===id))throw Error('Update channel permissions before deleting this role.')
      for (const k in s.assign) if (s.assign[k] === id) delete s.assign[k];
    });
  if (op === 'assign')
    return dialog(
      'Assign role',
      select(
        'Role',
        'role',
        [['', 'Member'], ...m.space.roles.map((r) => [r.id, r.name])],
        m.space.assign[id],
      ),
      (v) => manifest('Changed role for ' + nick(m, id), (s) => (s.assign[id] = v.role)),
    );
  if (op === 'timeout')
    return dialog(
      'Freecord timeout',
      select('Duration', 'mins', [
        [0, 'Clear'],
        [5, '5 minutes'],
        [60, 'One hour'],
        [1440, 'One day'],
      ]) + '<small>Applies in this client. It cannot block a custom client.</small>',
      (v) =>
        manifest(
          'Timeout changed for ' + nick(m, id),
          (s) =>
            (s.timeouts[id] = {
              start: Date.now(),
              end: v.mins === '0' ? 0 : Date.now() + v.mins * 60000,
            }),
        ),
    );
  if (['ban', 'deputize', 'revoke-deputy'].includes(op))
    return yes(
      op + ' · ' + nick(m, id),
      'Freecord will apply this moderation action to the full key ' +
        id +
        '. Banning also revokes the shared invitation credential.',
      () => write(op, { target: id }),
    );
  if(op==='page')return yes('Add a history page','Create four new contracts for future posts, polls, votes and attachments. The current history stays visible.',()=>write('page',{c:id}),'Add storage')
  if(op==='unban')return yes('Restore member','Restore this signer and their invitation credential. Anyone who kept the same invitation can use its membership rights again.',()=>write('unban',{target:id}),'Restore')
  if (op === 'bans')return dialog('Freecord bans',(await api('bans')).map(b=>'<p>'+esc(b.time)+'</p><code>'+esc(b.key)+'</code>'+action('unban','Restore access','UserPlus',b.key)).join('')||'<p>No bans.</p>')
  if (op === 'audit')
    return dialog(
      'Community changes',
      '<small>Owner updates still in Freecord history</small>' +
        m.logs
          .slice()
          .reverse()
          .map(
            (l) => `<div>${esc(l.what)} <small>${esc(new Date(l.at).toLocaleString())}</small></div>`,
          )
          .join(''),
    );
  if (op === 'about')
    return dialog(
      'Freenet peer',
      `<p>${esc(session.mode)} · ${esc(m.config.privacy_mode)} room</p><label>Room owner key<code>${room}</code></label><label>My verifying key<code>${esc(m.self)}</code></label><p>${m.messages.length} visible records · ${m.config.max_message_size} bytes each</p><small>Last sync ${time(lastSnapshot)}. ${esc(m.warning || '')} Restricted channels have separate keys.</small>` +
        action('reload', 'Refresh peer', 'RefreshCw'),
    );
  if (op === 'prefs')
    return dialog(
      'Preferences',
      select(
        'Color theme',
        'theme',
        [
          ['dark', 'Midnight'],
          ['light', 'Daylight'],
          ['ink', 'Black'],
        ],
        pref.theme,
      ) +
        check('Compact messages', 'density', pref.density) +check('Share online status in the active community','presence',pref.presence)+
        check('Desktop alerts while in background', 'alerts', pref.alerts) +
        check('Hide notification previews', 'private', pref.private) +
        action('help', 'Keyboard & commands', 'Keyboard'),
      async (v) => {
        if (
          v.alerts &&
          (!window.Notification || (await Notification.requestPermission()) !== 'granted')
        )
          throw Error('Allow notifications in the browser first.');
        Object.assign(pref, {
          theme: v.theme,
          density: !!v.density,presence:!!v.presence,
          alerts: !!v.alerts,
          private: !!v.private,
        });
        set('prefs', pref);heartbeat();
        apply();
      },
    );
  if (op === 'help')
    return dialog(
      'Shortcuts & commands',
      '<p>Ctrl / ⌘ + K · Search<br>Enter · Send<br>Shift + Enter · New line<br>Esc · Cancel or close panel<br>↑ · Edit last post</p><code>/poll /invite /event /roll /me /nick /search</code><p>**bold** · *italic* · ~~deleted~~ · ||spoiler|| · `code`</p>',
    );
  if (op === 'read-all') {
    for (const p of posts()) local.read[p.channel] = Date.now();
    save();
    nav();
    return;
  }
  if (op === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            posts().filter((p) => !p.dm),
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    );
    a.download = 'freecord-' + room.slice(0, 8) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  if (op === 'block' || op === 'fold' || op === 'mute' || op === 'save') {
    const list = { block: 'blocked', fold: 'fold', mute: 'mute', save: 'saved' }[op];
    toggle((local[list] ??= []), op === 'mute' ? dest : id);
    save();
    render();
    return;
  }
  if (op === 'group') {
    const candidates = m.members.filter(
      (x) => x.verifying_key !== m.self && !local.blocked.includes(x.verifying_key),
    );
    if (!candidates.length) throw Error('Invite a member first.');
    return dialog(
      'New encrypted group',
      input('Group name', 'title') +
        '<small>Creates a new private Freecord room and sends individual invitations in this community.</small>' +
        candidates.map((x) => check(nick(m, x.verifying_key), 'to-' + x.verifying_key)).join(''),
      async (v) => {
        const targets = candidates.filter((x) => v['to-' + x.verifying_key]);
        if (!targets.length) throw Error('Select a recipient.');
        const carrier = room;
        const result = await api('create', { name: v.title, nick: nick(m, m.self) });
        const failed = [];
        for (const user of targets) {
          try {
            await api('dm-invite', { room: carrier, other: result.room, target: user.verifying_key });
          } catch {
            failed.push(user.nickname);
          }
        }
        await boot(result.room);
        if (failed.length) error('Group created. Invite manually · ' + failed.join(', '));
      },
      'Create & invite',
    );
  }
  if (op === 'friend')
    return write('dm', { target: id, text: pack({ k: 'friend', add: !m.friends.get(id)?.sent }) });
  if (op === 'friends')
    return dialog(
      'Friends & requests',
      m.members
        .filter((x) => x.verifying_key !== m.self)
        .map((x) => {
          const f = m.friends.get(x.verifying_key);
          return (
            member(x.verifying_key) +
            '<small>' +
            (f?.sent && f.received
              ? 'Friends'
              : f?.received
                ? 'Received request'
                : f?.sent
                  ? 'Request sent'
                  : 'Community member') +
            '</small>'
          );
        })
        .join('') || '<p>Invite a friend first.</p>',
    );
  if (op === 'share-room')
    return dialog(
      'Send invitation',
      select(
        'Community',
        'other',
        rooms.filter((r) => r.owner_key !== room).map((r) => [r.owner_key, r.name]),
      ),
      (v) => write('dm-invite', { other: v.other, target: id }),
      'Send',
    );
  if (op === 'accept-dm') {
    const invite = recordOf(id);
    const other = invite.text.match(/room ([A-Za-z0-9_-]{8})/)?.[1];
    return dialog(
      'Join invited community',
      input('Nickname', 'nick', nick(m, m.self)),
      async (v) => {
        const r = await api('dm-accept', { nick: v.nick, target: invite.key, other });
        await boot(r.room_owner_key);
      },
      'Join',
    );
  }
  if (op === 'copy-invite' || op === 'copy-invite-link' || op === 'copy-key') return copy(id);
  if (op === 'copy') return copy(recordOf(id).text);
  if (op === 'link') return copy(location.origin + '/' + link(recordOf(id)));
  if (op === 'reveal') return el.classList.toggle('revealed');
  if (op === 'pin' || op === 'hide')
    return manifest(op === 'pin' ? 'Changed pins' : 'Hid a message', (s) =>
      toggle(op === 'pin' ? s.pins : s.hidden, id),
    );
  if (op === 'delete' || op === 'purge')
    return yes(
      'Remove message',
      'This operation updates Freecord. Others may retain copies. Uploaded chunks can remain in their file contract.',
      () => write(op, { id }),
      'Remove',
    );
  if (op === 'preview') {
    const p = recordOf(id),
      url = p.art ? '/field.svg' : p.file.url;
    return dialog(
      p.file?.name || 'Twilight',
      `<img class="full" alt="Preview" src="${url}"><a href="${url}" download="${esc(p.file?.name || 'Twilight.svg')}">Save image</a>`,
    );
  }
  if (op === 'reply' || op === 'edit') {
    if (record) throw Error('Finish recording first.');
    file = null;
    edit = reply = '';
    if (op === 'reply') reply = id;
    else {
      edit = id;
      draft.value = recordOf(id).text;
      autosize();
    }
    composer();
    draft.focus();
    return;
  }
  if (op === 'cancel') {
    if (edit) {
      draft.value = get(draftKey(), '');
    }
    if (record) {
      record.cancelled = true;
      record.stop();
    }
    reply = edit = '';
    file = null;
    composer();
    autosize();
    return;
  }
  if (op === 'emoji' || op === 'react-picker') return picker(id);
  if (op === 'insert') return insert(el.dataset.emoji);
  if (op === 'emote') return insert(':' + id + ':');
  if (op === 'react') {
    const emoji = el.dataset.emoji;
    return write(recordOf(id).reactors?.[emoji]?.includes(m.me.member_id) ? 'unreact' : 'react', {
      id,
      emoji,
    });
  }
  if (op === 'add')
    return dialog(
      'Add to message',
      iconList([
        [
          'upload',
          isDM() ? 'Attach file · up to 8,000 bytes' : 'Attach file · up to 512 KiB',
          'Paperclip',
        ],
        ['record', 'Voice note', 'Mic'],
        ...(!isDM()
          ? [
              ['poll', 'Create poll', 'ChartNoAxesColumn'],
              ['event', 'Schedule event', 'CalendarDays'],
            ]
          : []),
        ['help', 'Commands & formatting', 'Keyboard'],
      ]),
    );
  if (op === 'upload') {
    if (edit) throw Error('Finish editing first');
    return $('#upload').click();
  }
  if (op === 'record') {
    if (edit) throw Error('Finish editing first');
    return voiceNote();
  }
  if (op === 'stickers')
    return dialog(
      'Custom emoji',
      input('Short name', 'name', '', 16) +
        '<input type="file" name="icon" accept="image/*" required>' +
        m.space.emotes
          .map((e) => action('drop-emote', 'Remove :' + e.name + ':', 'Trash2', e.name))
          .join(''),
      async (v) => {
        const f = await encodeFile(v.icon, 3200);
        if (!/^[a-z0-9_-]+$/i.test(v.name) || !f.url.startsWith('data:image/'))
          throw Error('Use a simple name and a small image.');
        await manifest('Added emoji ' + v.name, (s) => s.emotes.push({ name: v.name, src: f.url }));
      },
    );
  if (op === 'drop-emote')
    return manifest('Removed emoji', (s) => (s.emotes = s.emotes.filter((e) => e.name !== id)));
  if (op === 'vote') {
    const p = recordOf(id),
      i = Number(el.dataset.option);
    if (!p.options || (p.deadline && p.deadline <= Date.now())) throw Error('Poll closed');
    return write('send', {
      text: pack({ k: 'vote', id, option: p.votes.get(m.self) === i ? -1 : i }),
    });
  }
  if (op === 'event' || op === 'poll') {
    if (isDM()) selectDest(m.space.channels.some((c) => c.id === 'events') ? 'events' : 'general');
    if (edit || reply) throw Error('Finish editing or replying first');
    return dialog(
      op === 'poll' ? 'Create a poll' : 'Schedule an event',
      input(op === 'poll' ? 'Question' : 'Event name', 'text', '', 160) +
        (op === 'poll'
          ? area('Options · one per line', 'choices', '', 600) +
            select('Close after', 'hours', [
              [0, 'No deadline'],
              [1, '1 hour'],
              [24, '1 day'],
              [168, '1 week'],
            ])
          : input('Local date & time', 'date', '', 30, 'datetime-local')) +
        '<small>Votes are visible to room members.</small>',
      async (v) => {
        const options = v.choices
          ? v.choices
              .split('\n')
              .map((x) => x.trim())
              .filter(Boolean)
          : ['Going', 'Maybe', 'Can’t go'];
        if (options.length < 2 || options.length > 10) throw Error('Choose 2 to 10 options');
        if (v.date && new Date(v.date).getTime() <= Date.now()) throw Error('Pick a future date');
        await sendPost({
          text: v.text,
          options,
          event: v.date ? new Date(v.date).getTime() : 0,
          deadline: +v.hours ? Date.now() + v.hours * 3600000 : 0,
        });
        scroll = true;
        await refresh(true);
      },
      'Publish',
    );
  }
  if (op === 'voice' && native && !navigator.mediaDevices?.getUserMedia)throw Error('This sandbox cannot open your mic. Use the local client for calls.')
  if (op === 'voice')
    return yes(
      'Join ' + current().name,
      'Direct WebRTC calls may reveal your IP to participants. Voice sessions are announced in this room. Signaling travels in Freecord DMs.',
      () => voice.join(m, current()),
      'Join',
    );
  if (op === 'send') return send();
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  e.preventDefault();
  handle(el.dataset.act, el.dataset.id, el).catch(error);
});
$('#upload').onchange = (e) => {
  const f = e.target.files[0];
  if (f) attach(f).catch(error);
  e.target.value = '';
};
draft.oninput = () => {
  autosize();
  if (!edit) set(draftKey(), draft.value);
};
draft.onpaste = (e) => {
  const f = e.clipboardData.files[0];
  if (f) {
    e.preventDefault();
    attach(f).catch(error);
  }
};
draft.onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send().catch(error);
  }
  if (e.key === 'ArrowUp' && !draft.value && !isDM()) {
    const last = m.posts.filter((p) => p.channel === dest && p.key === m.self).at(-1);
    if (last) handle('edit', last.id);
  }
};
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyV') voice.talk(false);
});
window.addEventListener('blur', () => voice.talk(false));
document.onkeydown = (e) => {
  if (
    voice.ptt &&
    e.code === 'KeyV' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.target.closest('input,textarea,select') &&
    !modal.open
  )
    voice.talk(true);
  if (modal.open || !m) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    handle('search');
  }
  if (e.key === 'Escape') {
    drawer = '';
    panel();
    handle('cancel');
    handle('close-side');
  }
};
function inviteLink(code) {
  const query = '?invitation=' + encodeURIComponent(code);
  const contract = location.pathname.match(/^\/v1\/contract\/web\/([^/]+)\//);
  return contract ? 'https://freenet.org/open#' + contract[1] + '/' + query : location.origin + '/' + query;
}
const validInvite = (code) => (typeof code === 'string' && code.startsWith('FC2.') && code.length <= 20000 ? code : '');
function readInviteUrl() {
  const params = new URLSearchParams(location.search);
  const fromQuery = params.get('invitation');
  if (fromQuery !== null) {
    params.delete('invitation');
    const query = params.toString();
    try {
      history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
    } catch {}
    const code = validInvite(fromQuery);
    if (code) return code;
  }
  const match = location.hash.match(/^#invite=(.+)$/);
  if (!match) return '';
  try {
    history.replaceState(null, '', location.pathname + location.search);
  } catch {}
  try {
    return validInvite(decodeURIComponent(match[1]));
  } catch {
    return '';
  }
}
async function follow() {
  const invite = readInviteUrl();
  if (invite) {
    pendingInvite = invite;
    return handle('join');
  }
  const [r, c, id] = location.hash.slice(1).split('/');
  if (id && rooms.some((x) => x.owner_key === r)) {
    if (r !== room) await boot(r);
    go(id);
  }
}
window.onhashchange = () => follow().catch(error);
let vaultError='', migratedPhrase=''
if(native&&!native.vaultCtx){
  try{
    if(native.vaultToken)await native.openAutoVault(native.vaultToken)
    else if(Object.keys(native.users).length)migratedPhrase=await newRecoveryIdentity()
    else if(native.vaultSalt)vaultError='This link uses an older vault format. Open your identity backup file instead.'
  }catch(e){vaultError=e.message}
}
pendingInvite = readInviteUrl();
await boot();
if(vaultError)error(vaultError);
else if(migratedPhrase)await showBackup(migratedPhrase);
if (m) {
  if (isDM()) {
    mode = 'dm';
    nav();
  }
  await follow();
}
if (pendingInvite) handle('join').catch(error);
else if(!vaultError&&native&&native.vaultToken&&!native.vaultCtx&&!m&&!modal.open)handle('unlock').catch(error);
function heartbeat(){
 if(m&&pref.presence&&!document.hidden&&m.statuses.get(m.self)?.status!=='Invisible')api('presence',{status:'Online'}).catch(error)
}
setInterval(heartbeat,45000)
heartbeat()
let pendingPush
function wake(){
 clearTimeout(pendingPush)
 pendingPush=setTimeout(async()=>{
   if(refreshing)await refreshing.catch(()=>{})
   if(m)refresh().catch(error)
 },125)
}
if(native)native.changed(wake)
else{
 const updates=new EventSource('/changes')
 updates.onmessage=wake
 updates.onopen=wake
}
setInterval(()=>{if(m&&voice.sid)voice.update(m,local.blocked)},8000)
setInterval(()=>{if(m)refresh().catch(()=>{})},60000)
document.onvisibilitychange = () => {
  if (!document.hidden && m) refresh(true).catch(error);
};
