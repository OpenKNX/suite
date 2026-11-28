import { parseXml } from './xml.js';

export const TRACKED_NAMES = new Set(['DeviceInstance', 'GroupAddresses', 'ProjectTraces', 'Tags', 'DeviceCertificates', 'ToDoItems', 'UserFiles', 'AddinData']);
const identities = new WeakMap();
export function identOf(el) {
  let t = identities.get(el);
  if (!t) { t = {}; identities.set(el, t); }
  return t;
}
export function adoptIdentities(oldRoot, oldText, newRoot, newText) {
  const keyOf = (el) => `${el.name}|${el.attrs?.Id ?? ''}`;
  const walk = (el, fn) => {
    if (TRACKED_NAMES.has(el.name)) { fn(el); return; }
    for (const c of el.children) walk(c, fn);
  };
  const olds = new Map();
  walk(oldRoot, (el) => { const k = keyOf(el); olds.set(k, olds.has(k) ? null : (identities.has(el) ? el : null)); });
  const count = new Map();
  walk(newRoot, (el) => { const k = keyOf(el); count.set(k, (count.get(k) ?? 0) + 1); });
  let n = 0;
  walk(newRoot, (el) => {
    const k = keyOf(el);
    const o = count.get(k) === 1 ? olds.get(k) : null;
    if (!o || o.span.end < 0 || el.span.end < 0) return;
    const len = o.span.end - o.span.start;
    if (len !== el.span.end - el.span.start || oldText.slice(o.span.start, o.span.end) !== newText.slice(el.span.start, el.span.end)) return;
    identities.set(el, identities.get(o));
    n++;
  });
  return n;
}
function carry(n, o) {
  if (!TRACKED_NAMES.has(o.name)) return;
  const t = identities.get(o);
  if (t) identities.set(n, t);
}

export function thaw(orig) {
  const src = new Map();
  const copy = (e) => {
    const c = { name: e.name, attrs: { ...e.attrs }, children: e.children.length ? e.children.map(copy) : [] };
    if (e.text !== undefined) c.text = e.text;
    if (e.texts) c.texts = e.texts.map((t) => ({ ...t }));
    src.set(c, e);
    return c;
  };
  return { copy: copy(orig), src };
}

function sameAttrs(a, b) {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length === kb.length) {
    let i = 0;
    for (; i < ka.length; i++) if (ka[i] !== kb[i] || a[ka[i]] !== b[kb[i]]) break;
    if (i === ka.length) return true;
  }
  const ea = ka.filter((k) => a[k] !== undefined && a[k] !== null);
  const eb = kb.filter((k) => b[k] !== undefined && b[k] !== null);
  return ea.length === eb.length && ea.every((k, i) => k === eb[i] && String(a[k]) === String(b[k]));
}
function deepSame(w, o) {
  if (w.name !== o.name || w.children.length !== o.children.length || !sameAttrs(w.attrs, o.attrs)) return false;
  if (!w.children.length) return (w.text ?? '') === (o.text ?? '');
  const tw = w.texts ?? [];
  const to = o.texts ?? [];
  if (tw.length !== to.length || tw.some((x, i) => x.at !== to[i].at || x.text !== to[i].text)) return false;
  return w.children.every((c, i) => deepSame(c, o.children[i]));
}

function deepFreeze(e) {
  Object.freeze(e.attrs);
  Object.freeze(e.span);
  if (e.texts) { for (const t of e.texts) Object.freeze(t); Object.freeze(e.texts); }
  for (const c of e.children) deepFreeze(c);
  Object.freeze(e.children);
  return Object.freeze(e);
}

function parseFragment(frag, base, depth, ser) {
  const root = parseXml(frag, { spans: true });
  if (root.children.length !== 1) throw new Error('Splice: Fragment ist kein einzelnes Element');
  if (ser.fragment(root.children[0], depth) !== frag) throw new Error('Splice: Fragment ist nach dem Parsen nicht mehr dasselbe (keine Normalform)');
  const shiftIn = (e) => {
    const s = e.span;
    s.start += base; s.end += base;
    if (s.innerStart >= 0) s.innerStart += base;
    if (s.innerEnd >= 0) s.innerEnd += base;
    for (const c of e.children) shiftIn(c);
  };
  const e = root.children[0];
  shiftIn(e);
  return deepFreeze(e);
}

function shiftTree(o, d) {
  const s = o.span;
  const n = {
    name: o.name,
    attrs: o.attrs,
    children: o.children.length ? Object.freeze(o.children.map((c) => shiftTree(c, d))) : o.children,
    span: Object.freeze({ start: s.start + d, end: s.end < 0 ? -1 : s.end + d, innerStart: s.innerStart < 0 ? -1 : s.innerStart + d, innerEnd: s.innerEnd < 0 ? -1 : s.innerEnd + d }),
  };
  if (o.text !== undefined) n.text = o.text;
  if (o.texts) n.texts = o.texts;
  carry(n, o);
  return Object.freeze(n);
}

function rewrite(w, o, depth, c) {
  const s = o.span;
  const frag = c.ser.fragment(w, depth);
  const node = parseFragment(frag, s.start + c.delta, depth, c.ser);
  c.edits.push({ at: s.start, del: s.end - s.start, ins: frag });
  c.delta += frag.length - (s.end - s.start);
  return node;
}

function merge(w, o, depth, c) {
  const d0 = c.delta;
  const e0 = c.edits.length;
  const s = o.span;
  const oc = o.children;
  const wc = w.children;
  const split = oc.length > 0 && wc.length > 0 && w.name === o.name && !c.ser.isMixed(o) && !c.ser.isMixed(w);
  if (!split) return deepSame(w, o) ? (d0 === 0 ? o : shiftTree(o, d0)) : rewrite(w, o, depth, c);

  let attrs = o.attrs;
  let openDelta = 0;
  if (!sameAttrs(w.attrs, o.attrs)) {
    const tag = `${c.ser.openTag(w)}>`;
    const del = s.innerStart - s.start;
    c.edits.push({ at: s.start, del, ins: tag });
    openDelta = tag.length - del;
    c.delta += openDelta;
    attrs = Object.freeze(parseXml(`${tag.slice(0, -1)} />`).children[0].attrs);
    if (c.ser.openTag({ name: w.name, attrs }) !== tag.slice(0, -1)) throw new Error('Splice: Start-Tag ist nach dem Parsen nicht mehr dasselbe (keine Normalform)');
  }

  const n = oc.length;
  const m = wc.length;
  let a = 0;
  while (a < n && a < m && c.src.get(wc[a]) === oc[a]) a++;
  let b = 0;
  while (b < n - a && b < m - a && c.src.get(wc[m - 1 - b]) === oc[n - 1 - b]) b++;
  const out = [];
  for (let i = 0; i < a; i++) out.push(merge(wc[i], oc[i], depth + 1, c));
  const om = n - a - b;
  const wm = m - a - b;
  if (om || wm) {
    const ind = '  '.repeat(depth + 1);
    const SEP = `\r\n${ind}`;
    const frs = [];
    for (let k = 0; k < wm; k++) frs.push(c.ser.fragment(wc[a + k], depth + 1));
    let at; let del; let ins; let lead = 0;
    if (om && wm) { at = oc[a].span.start; del = oc[n - b - 1].span.end - at; ins = frs.join(SEP); }
    else if (wm) {
      if (a < n) { at = oc[a].span.start; del = 0; ins = frs.join(SEP) + SEP; }
      else { at = oc[n - 1].span.end; del = 0; lead = SEP.length; ins = SEP + frs.join(SEP); }
    } else {
      ins = '';
      if (b > 0) { at = oc[a].span.start; del = oc[n - b].span.start - at; }
      else { at = oc[a - 1].span.end; del = oc[n - 1].span.end - at; }
    }
    let pos = at + c.delta + lead;
    for (const frag of frs) { out.push(parseFragment(frag, pos, depth + 1, c.ser)); pos += frag.length + SEP.length; }
    c.edits.push({ at, del, ins });
    c.delta += ins.length - del;
  }
  for (let j = 0; j < b; j++) out.push(merge(wc[m - b + j], oc[n - b + j], depth + 1, c));

  if (d0 === 0 && c.delta === 0 && attrs === o.attrs && out.length === n && out.every((x, i) => x === oc[i])) return o;
  const node = {
    name: w.name,
    attrs,
    children: Object.freeze(out),
    span: Object.freeze({ start: s.start + d0, end: s.end + c.delta, innerStart: s.innerStart + d0 + openDelta, innerEnd: s.innerEnd + c.delta }),
  };
  if (c.edits.length === e0) carry(node, o);
  return Object.freeze(node);
}

export function spliceXml({ text, orig, work, src, ser }) {
  const c = { src, ser, edits: [], delta: 0 };
  const knx = merge(work, orig, 0, c);
  if (!c.edits.length) return { text, edits: [], root: null };
  let out = '';
  let prev = 0;
  for (const e of c.edits) { out += text.slice(prev, e.at) + e.ins; prev = e.at + e.del; }
  out += text.slice(prev);
  const root = Object.freeze({ name: '#root', attrs: Object.freeze({}), children: Object.freeze([knx]), span: Object.freeze({ start: 0, end: out.length, innerStart: 0, innerEnd: out.length }) });
  return { text: out, edits: c.edits, root };
}
