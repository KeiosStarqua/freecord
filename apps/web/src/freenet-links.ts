// Resolve Freenet web-contract and share links to the reader's own node,
// ported from River's `ui/src/util/share_link.rs` and `markdown.rs`.
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
const REST = /^[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%{}|^]*$/;
const MAX_REST = 2000;

function isContractId(id: string): boolean {
  return (id.length === 43 || id.length === 44) && BASE58.test(id);
}

function isDotSegment(seg: string): boolean {
  const s = seg.toLowerCase();
  return s === '.' || s === '%2e' || s === '..' || s === '.%2e' || s === '%2e.' || s === '%2e%2e';
}

function hasDotSegment(suffix: string): boolean {
  const path = suffix.split(/[?#]/, 1)[0];
  return path.split('/').some(isDotSegment);
}

// Everything after the id of a share link must stay under `/v1/contract/web/<id>`.
function isAllowedRest(rest: string): boolean {
  if (rest.length > MAX_REST || !REST.test(rest) || rest.startsWith('//')) return false;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] !== '%') continue;
    const hex = rest.slice(i + 1, i + 3);
    if (!/^[0-9a-fA-F]{2}$/.test(hex)) return false;
    const code = parseInt(hex, 16);
    if (code <= 0x1f || code === 0x7f) return false;
  }
  return !hasDotSegment(rest);
}

function parseShareFragment(raw: string): { id: string; rest: string } | null {
  const m = /^([1-9A-HJ-NP-Za-km-z]+)([\s\S]*)$/.exec(raw);
  if (!m || !isContractId(m[1]) || !isAllowedRest(m[2])) return null;
  return { id: m[1], rest: m[2] };
}

function parseShareLink(token: string): string | null {
  const origin = 'https://freenet.org';
  if (token.slice(0, origin.length).toLowerCase() === origin) {
    const rest = token.slice(origin.length);
    const raw = rest.startsWith('/open#')
      ? rest.slice('/open#'.length)
      : rest.startsWith('/open/#')
        ? rest.slice('/open/#'.length)
        : null;
    const frag = raw === null ? null : parseShareFragment(raw);
    return frag ? '/v1/contract/web/' + frag.id + frag.rest : null;
  }
  if (token.slice(0, 8).toLowerCase() === 'freenet:') {
    const rest = token.slice(8);
    if (rest.startsWith('//')) {
      const frag = parseShareFragment(rest.slice(2));
      // Desktops lowercase host names; refuse a lowercased id in that form.
      if (!frag || !/[A-Z]/.test(frag.id)) return null;
      return '/v1/contract/web/' + frag.id + frag.rest;
    }
    if (rest.startsWith('/')) return null;
    const frag = parseShareFragment(rest);
    return frag ? '/v1/contract/web/' + frag.id + frag.rest : null;
  }
  return null;
}

function parseWebContractUrl(url: string): { path: string; id: string; suffix: string } | null {
  const scheme = /^(https?):\/\//i.exec(url);
  if (!scheme) return null;
  const after = url.slice(scheme[0].length);
  if (/[\u0000-\u0020\u007f]/.test(after)) return null;
  const idx = after.search(/[/?#\\]/);
  if (idx <= 0 || after[idx] !== '/') return null;
  const path = after.slice(idx);
  const marker = '/v1/contract/web/';
  const marker2 = '/v2/contract/web/';
  if (!path.startsWith(marker) && !path.startsWith(marker2)) return null;
  const afterMarker = path.slice(marker.length);
  const id = /^[1-9A-HJ-NP-Za-km-z]+/.exec(afterMarker)?.[0] ?? '';
  if (!isContractId(id)) return null;
  const suffix = afterMarker.slice(id.length);
  if (suffix && !/^[/?#]/.test(suffix)) return null;
  if (suffix.includes('\\') || hasDotSegment(suffix)) return null;
  return { path, id, suffix };
}

/** Same-origin path for a Freenet web-contract or share link, or null. */
export function resolveFreenetUrl(token: string): string | null {
  const share = parseShareLink(token);
  if (share) return share;
  const url = token.startsWith('//') ? 'http:' + token : token;
  return parseWebContractUrl(url)?.path ?? null;
}

// Short link text for a pasted gateway URL, like River's `beautify_freenet_label`:
// `freenet:<first 8 of id>[suffix]`, with only-slash suffix dropped.
export function beautifyFreenetLabel(token: string): string | null {
  const parsed = parseWebContractUrl(token);
  if (!parsed) return null;
  const id = parsed.id.slice(0, 8);
  const room = /^\/\?room=([1-9A-HJ-NP-Za-km-z]+)$/.exec(parsed.suffix);
  if (room && isContractId(room[1])) return 'freenet:' + id + '/?room=' + room[1].slice(0, 12);
  const seen = parsed.suffix.toLowerCase();
  if (seen.includes('freenet') || seen.includes('contract/web')) return null;
  const tokens = parsed.suffix.replace(/%[0-9a-f]{2}/gi, ' ').split(/[^1-9A-HJ-NP-Za-km-z]+/);
  if (tokens.some(isContractId)) return null;
  const suffix = parsed.suffix === '/' ? '' : parsed.suffix;
  return 'freenet:' + id + suffix;
}
