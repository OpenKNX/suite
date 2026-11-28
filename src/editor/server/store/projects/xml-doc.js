import fs from 'node:fs';
import path from 'node:path';
import { decodeText } from '../../../../shared/core/knxproj-container.js';
import { isNormal } from '../../../../shared/core/knxproj-write.js';
import { parseXml } from '../../../../shared/core/xml.js';
import { corruptXmlError, StoreError } from './base.js';
import { runBarrier } from './deferred.js';
import { rawPath } from './io.js';
import { journalGen } from './journal.js';
import { readXmlFiles } from './derive.js';

export const XML_DOC_MAX = 2;
export const TREE_IDLE_MS = 5 * 60_000;
export const DOC_IDLE_MS = 30 * 60_000;

let backgroundDepth = 0;
export function background(fn) { backgroundDepth++; try { return fn(); } finally { backgroundDepth--; } }
export const inBackground = () => backgroundDepth > 0;

export const isFrozenWrite = (e) => e instanceof TypeError && /read only|not extensible|frozen|Cannot (assign|add|delete|define)/i.test(e.message);
export function rethrowFrozen(e) { if (isFrozenWrite(e)) throw e; }

const MAX_INSTALLATIONS = 32;
const CANDIDATES = ['project.xml', ...Array.from({ length: MAX_INSTALLATIONS }, (_, i) => `${i}.xml`)];
const isXmlName = (name) => /^(project|\d+)\.xml$/.test(name);

function statKey(box, name, file = rawPath(box, `project/${name}`)) {
  try {
    const s = fs.statSync(file, { throwIfNoEntry: false });
    return s ? `${s.size}/${s.mtimeMs}/${s.ino}/${s.ctimeMs}` : '-';
  } catch { return '-'; }
}
export function statKeys(box) {
  let present = null;
  try { present = new Set(fs.readdirSync(path.dirname(rawPath(box, `project/${CANDIDATES[0]}`))).map((n) => n.toLowerCase())); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') present = new Set(); }
  return new Map(CANDIDATES.map((n) => {
    const file = rawPath(box, `project/${n}`);
    return [n, present && !present.has(path.basename(file).toLowerCase()) ? '-' : statKey(box, n, file)];
  }));
}
export const joinKeys = (keys) => [...keys.values()].join('|');

const DAMAGE_CODES = new Set(['rawCorrupt', 'rawMissing', 'noXml']);
export const isDamage = (e) => e instanceof StoreError && DAMAGE_CODES.has(e.extra?.code);
const damageMarks = new Map();
const DAMAGE_MAX = 64;
export function markDamaged(box, error, key = joinKeys(statKeys(box))) {
  damageMarks.delete(box.dir);
  damageMarks.set(box.dir, { error, key });
  while (damageMarks.size > DAMAGE_MAX) damageMarks.delete(damageMarks.keys().next().value);
}
export function damageOf(box) {
  const m = damageMarks.get(box.dir);
  if (!m) return null;
  if (m.key === joinKeys(statKeys(box))) return m.error;
  damageMarks.delete(box.dir);
  return null;
}
export const noXmlError = () => new StoreError(409, 'Das Projekt enthält keine Projekt-XML.', { code: 'noXml' });

function deepFreeze(el) {
  Object.freeze(el);
  Object.freeze(el.attrs);
  Object.freeze(el.children);
  if (el.span) Object.freeze(el.span);
  if (el.texts) { for (const t of el.texts) Object.freeze(t); Object.freeze(el.texts); }
  for (const c of el.children) deepFreeze(c);
}

const BOM = Buffer.from([0xEF, 0xBB, 0xBF]);
let docSeq = 0;

export class XmlFile {
  constructor(name, text, bytes, version, key) {
    this.name = name;
    this.text = text;
    this.bytes = bytes;
    this.version = version;
    this.statKey = key;
    this._tree = null;
    this._normal = null;
    this.box = null;
    this.doc = null;
  }
  get tree() {
    if (!this._tree) this._tree = this._parse();
    return this._tree;
  }
  get spanTree() { return this.tree; }
  _parse() {
    let t;
    try { t = parseXml(this.text, { spans: true }); } catch (e) {
      const err = corruptXmlError(e);
      if (this.box && this.doc && isDamage(err) && statKey(this.box, this.name) === this.statKey) markDamaged(this.box, err, this.doc.key);
      throw err;
    }
    deepFreeze(t);
    return t;
  }
  dropTree() { this._tree = null; }
  get normal() {
    if (this._normal === null) {
      try { this._normal = !!this.bytes && isNormal(this.text, this.tree) && this.bytes.equals(Buffer.concat([BOM, Buffer.from(this.text, 'utf8')])); } catch { this._normal = false; }
    }
    return this._normal;
  }
  get bom() { return this.bytes ? this.bytes[0] === 0xEF && this.bytes[1] === 0xBB && this.bytes[2] === 0xBF : null; }
}

export class XmlDoc {
  constructor({ cipher, files, keys, version = 1, id = ++docSeq, gen = 0 }) {
    this.id = id;
    this.cipher = cipher;
    this.gen = gen;
    this.files = files;
    this.keys = keys;
    this.key = joinKeys(keys);
    this.version = version;
    for (const f of files.values()) if (f.box) f.doc = this;
    this.used = Date.now();
    const installations = [...files.values()].filter((f) => f.name !== 'project.xml').sort((a, b) => parseInt(a.name, 10) - parseInt(b.name, 10));
    const doc = this;
    this.view = {
      docKey: `d${this.id}:${version}`,
      projectXml: files.get('project.xml')?.text ?? null,
      installations: installations.map((f) => ({ file: f.name, text: f.text })),
      tree: (name) => { const f = doc.files.get(name); return f?.text ? f.tree : null; },
      held: (name) => { const f = doc.files.get(name); return f?.text ? { root: f.tree, text: f.text, get normal() { return f.normal; } } : null; },
    };
  }

  static load(box) {
    runBarrier(box.dir, { soft: true });
    const keys = statKeys(box);
    const bytes = new Map();
    let read;
    try { read = readXmlFiles(box, bytes); } catch (e) { if (isDamage(e) && !box.cipher) markDamaged(box, e, joinKeys(keys)); throw e; }
    if (!read) { if (!box.cipher) markDamaged(box, noXmlError(), joinKeys(keys)); return null; }
    const files = new Map();
    const add = (name, text) => { const f = new XmlFile(name, text, bytes.get(name) ?? null, 1, keys.get(name)); f.box = box; files.set(name, f); };
    add('project.xml', read.projectXml);
    for (const f of read.installations) add(f.file, f.text);
    return new XmlDoc({ cipher: box.cipher, files, keys, gen: journalGen(box.dir) });
  }

  next(box, written) {
    const version = this.version + 1;
    const files = new Map(this.files);
    for (const w of written) {
      if (typeof w.plain === 'string' && w.tree && isXmlName(w.name)) {
        const f = new XmlFile(w.name, w.plain, w.data, version, null);
        f._tree = w.tree;
        f._normal = true;
        files.set(w.name, f);
        continue;
      }
      if (typeof w.text !== 'string' || !isXmlName(w.name) || !w.text.isWellFormed()) return null;
      const text = w.text.charCodeAt(0) === 0xFEFF ? decodeText(w.data) : w.text;
      files.set(w.name, new XmlFile(w.name, text, w.data, version, null));
    }
    const keys = statKeys(box);
    for (const f of files.values()) if (f.statKey === null) f.statKey = keys.get(f.name);
    return new XmlDoc({ cipher: box.cipher, files, keys, version, id: this.id, gen: journalGen(box.dir) });
  }

  rekey(box) {
    const keys = statKeys(box);
    this.keys = keys;
    this.key = joinKeys(keys);
    this.gen = journalGen(box.dir);
    for (const f of this.files.values()) f.statKey = keys.get(f.name);
  }

  dropTrees() { for (const f of this.files.values()) f.dropTree(); }

  bytesOf(name) { return this.files.get(name)?.bytes ?? null; }
}

export class XmlDocs extends Map {
  constructor(max = XML_DOC_MAX, { treeMs = TREE_IDLE_MS, docMs = DOC_IDLE_MS, now = Date.now } = {}) {
    super();
    this.max = max;
    this.treeMs = treeMs;
    this.docMs = docMs;
    this.now = now;
    this.spare = null;
    this.timer = null;
  }
  get(prj) { return super.get(prj) ?? (this.spare?.prj === prj ? this.spare.doc : undefined); }
  set(prj, doc) {
    doc.used = this.now();
    if (this.spare?.prj === prj) this.spare = null;
    if (inBackground() && !super.has(prj)) { this.spare = { prj, doc }; this.arm(); return this; }
    super.delete(prj);
    super.set(prj, doc);
    while (this.size > this.max) super.delete(this.keys().next().value);
    this.arm();
    return this;
  }
  delete(prj) {
    if (this.spare?.prj === prj) this.spare = null;
    return super.delete(prj);
  }
  clear() { this.spare = null; super.clear(); }
  touch(prj) {
    const d = this.get(prj);
    if (!d) return;
    d.used = this.now();
    if (inBackground()) return;
    this.spare = this.spare?.prj === prj ? null : this.spare;
    super.delete(prj);
    super.set(prj, d);
    while (this.size > this.max) super.delete(this.keys().next().value);
  }
  sweep() {
    const t = this.now();
    for (const [prj, d] of [...this.entries(), ...(this.spare ? [[this.spare.prj, this.spare.doc]] : [])]) {
      if (t - d.used >= this.docMs) this.delete(prj);
      else if (t - d.used >= this.treeMs) d.dropTrees();
    }
  }
  arm() {
    if (this.timer) return;
    const ref = new WeakRef(this);
    this.timer = setInterval(() => {
      const me = ref.deref();
      if (!me) return;
      me.sweep();
      if (!me.size && !me.spare) { clearInterval(me.timer); me.timer = null; }
    }, 60_000);
    this.timer.unref?.();
  }
}
