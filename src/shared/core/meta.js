
import { parseXml, child, kids, decode } from './xml.js';
import { reconstructModeOf } from './reconstruct-mode.js';
import { schemaOf } from './knxproj-master.js';
import { etsClassOf, productSchemaAllowed, ETS6_SCHEMA } from './schema-caps.js';
import { entryPath } from './zip-path.js';
import { isTrue } from './xsd-boolean.js';
import { instantiate } from './instances.js';
import { pickText, appName } from './app-name.js';

const META_VERSION = 8;
const dict = () => Object.create(null);
const MEDIUM = { 'MT-0': 'TP', 'MT-1': 'PL110', 'MT-2': 'RF', 'MT-5': 'IP' };

function readTranslations(languages, out) {
  for (const lang of kids(languages, 'Language')) {
    const id = lang.attrs.Identifier;
    if (!id) continue;
    for (const unit of kids(lang, 'TranslationUnit')) {
      for (const te of kids(unit, 'TranslationElement')) {
        for (const t of kids(te, 'Translation')) {
          if (!t.attrs.Text) continue;
          ((out[te.attrs.RefId] ??= dict())[t.attrs.AttributeName] ??= dict())[id] = t.attrs.Text;
        }
      }
    }
  }
  return out;
}

const textI18n = (lang, tr) => ({ ...(lang && { lang }), ...(tr && Object.keys(tr).length && { tr }) });

function hardwareOf(zip) {
  const out = [];
  for (const e of zip.getEntries()) {
    if (!/(^|\/)Hardware\.xml$/i.test(entryPath(e))) continue;
    const text = zip.readAsText(e);
    out.push({ schema: schemaOf(text), manu: child(child(child(parseXml(text, { detach: true }), 'KNX'), 'ManufacturerData'), 'Manufacturer') });
  }
  return out;
}

function readMeta(zip, hwFiles = hardwareOf(zip)) {
  const products = dict();
  const h2p = dict();
  const items = [];
  const i18n = { sections: dict(), items: dict() };
  const hwTr = dict();
  const productLang = dict();
  const peiSeen = new Map();
  let manufacturerId = null;
  let schema = null;
  for (const { schema: hwSchema, manu } of hwFiles) {
    schema = Math.max(schema ?? 0, hwSchema ?? 0) || null;
    manufacturerId ??= manu?.attrs.RefId;
    readTranslations(child(manu, 'Languages'), hwTr);
    for (const hw of kids(child(manu, 'Hardware'), 'Hardware')) {
      const a = hw.attrs;
      for (const p of kids(child(hw, 'Products'), 'Product')) {
        products[p.attrs.Id] = {
          text: p.attrs.Text, orderNumber: p.attrs.OrderNumber, railMounted: isTrue(p.attrs.IsRailMounted),
          widthMm: p.attrs.WidthInMillimeter, hardware: a.Name, serial: a.SerialNumber, hwVersion: a.VersionNumber,
          busCurrent: a.BusCurrent, coupler: isTrue(a.IsCoupler), powerSupply: isTrue(a.IsPowerSupply),
          ipEnabled: isTrue(a.IsIPEnabled),
          ...hardwareFlagFields(a),
        };
        productLang[p.attrs.Id] = p.attrs.DefaultLanguage;
      }
      for (const hp of kids(child(hw, 'Hardware2Programs'), 'Hardware2Program')) {
        h2p[hp.attrs.Id] = {
          medium: (hp.attrs.MediumTypes || '').split(/\s+/).filter(Boolean).map((m) => MEDIUM[m] ?? m),
          appIds: kids(hp, 'ApplicationProgramRef').map((r) => r.attrs.RefId),
          hasAp2: isTrue(a.HasApplicationProgram2),
          registration: child(hp, 'RegistrationInfo')?.attrs.RegistrationNumber,
          segmentCoupler: /(^|\s)SegmentCoupler(\s|$)/.test(hp.attrs.CouplerCapabilities ?? ''),
          ...(/(^|\s)SecurityProxy(\s|$)/.test(hp.attrs.CouplerCapabilities ?? '') ? { securityProxy: true } : {}),
          rf: rfOf(hp.attrs, isTrue(a.IsRFRetransmitter), isTrue(a.IsCoupler), isTrue(a.RuntimeUnidirectional)),
        };
      }
    }
  }
  for (const e of zip.getEntries()) {
    if (!/(^|\/)Catalog\.xml$/i.test(entryPath(e))) continue;
    const text = zip.readAsText(e);
    schema = Math.max(schema ?? 0, schemaOf(text) ?? 0) || null;
    const manu = child(child(child(parseXml(text, { detach: true }), 'KNX'), 'ManufacturerData'), 'Manufacturer');
    const catTr = readTranslations(child(manu, 'Languages'), dict());
    (function walk(sec, trail, ids) {
      for (const s of kids(sec, 'CatalogSection')) {
        const id = s.attrs.Id ?? `${ids.join('/')}/${s.attrs.Name}`;
        i18n.sections[id] ??= { name: s.attrs.Name, ...textI18n(s.attrs.DefaultLanguage, catTr[s.attrs.Id]?.Name) };
        walk(s, [...trail, s.attrs.Name], [...ids, id]);
      }
      for (const ci of kids(sec, 'CatalogItem')) {
        const known = h2p[ci.attrs.Hardware2ProgramRefId];
        const hp = known ?? {};
        const appId = known ? (known.hasAp2 ? primaryAppId(known.appIds, (id) => peiInZip(zip, id, peiSeen)) : known.appIds[0] ?? null) : appIdOfHardware2Program(ci.attrs.Hardware2ProgramRefId);
        const product = products[ci.attrs.ProductRefId];
        items.push({
          id: ci.attrs.Id, name: ci.attrs.Name, section: trail.join(' / '), sectionPath: trail,
          product: product ?? {}, appId, medium: hp.medium ?? [], registration: hp.registration,
          segmentCoupler: !!hp.segmentCoupler,
          ...(hp.securityProxy ? { securityProxy: true } : {}),
          ...(hp.rf && (hp.medium ?? []).includes('RF') ? { rf: hp.rf } : {}),
        });
        const pr = product && textI18n(productLang[ci.attrs.ProductRefId], hwTr[ci.attrs.ProductRefId]?.Text);
        i18n.items[ci.attrs.Id] = {
          sections: ids, ...textI18n(ci.attrs.DefaultLanguage, catTr[ci.attrs.Id]?.Name), ...(pr && Object.keys(pr).length && { product: pr }),
        };
      }
    })(child(manu, 'Catalog'), [], []);
  }
  let manufacturer = manufacturerId;
  const master = zip.getEntries().find((e) => /knx_master\.xml$/i.test(entryPath(e)));
  if (master && manufacturerId) {
    const m = new RegExp(`<Manufacturer Id="${manufacturerId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*Name="([^"]*)"`).exec(zip.readAsText(master));
    if (m) manufacturer = decode(m[1]);
  }
  return { manufacturerId, manufacturer, items, i18n, ...(schema && { schema }), noPluginApps: [...hardwareNoPluginAppIds(null, hwFiles)], ap2Apps: Object.values(h2p).filter((h) => h.hasAp2).flatMap((h) => h.appIds) };
}

function rfOf(attrs, retransmitter, isCoupler, runtimeUnidirectional = false) {
  const list = (v) => String(v ?? '').split(/\s+/).filter(Boolean);
  const rx = list(attrs.RFRxCapabilities);
  const tx = list(attrs.RFTxCapabilities);
  const caps = list(attrs.CouplerCapabilities);
  const coupler = { ready: caps.includes('RfReady'), multiFast: caps.includes('RfMultiFast'), multiSlow: caps.includes('RfMultiSlow') };
  return {
    rx, tx,
    multi: [...rx, ...tx].some((c) => c !== 'Ready') || (isCoupler && (coupler.multiFast || coupler.multiSlow)),
    semi: (tx.length > 0 && rx.length === 0) || runtimeUnidirectional,
    retransmitter,
    ...(isCoupler ? { coupler } : {}),
  };
}

function appIdOfHardware2Program(id) {
  const m = /^(M-[0-9A-F]+)_H-.*?_HP-(.+)$/i.exec(id ?? '');
  return m ? `${m[1]}_A-${m[2]}` : null;
}

function isPeiProgramXml(text) {
  const tag = /<ApplicationProgram\s[^>]*>/.exec(String(text ?? ''))?.[0] ?? '';
  return /\sProgramType\s*=\s*(["'])PeiProgram\1/.test(tag);
}
function primaryAppId(appIds, isPei) {
  const list = (appIds ?? []).filter(Boolean);
  if (list.length < 2 || isPei(list[0]) !== true) return list[0] ?? null;
  return list.find((id) => isPei(id) === false) ?? list[0];
}
function peiInZip(zip, appId, seen = new Map()) {
  if (seen.has(appId)) return seen.get(appId);
  const name = `${String(appId).toLowerCase()}.xml`;
  const e = zip.getEntries().find((x) => entryPath(x).split('/').pop().toLowerCase() === name);
  const pei = e ? isPeiProgramXml(zip.readAsText(e)) : null;
  seen.set(appId, pei);
  return pei;
}

const isHardwareRef = (id) => typeof id === 'string' && /^M-[0-9A-F]{4}_H-/i.test(id);
const hasHardwareAppIds = (entry) => Array.isArray(entry?.items) && entry.items.some((it) => isHardwareRef(it?.appId));
function fixItemApps(entry) {
  let changed = false;
  for (const it of Array.isArray(entry?.items) ? entry.items : []) {
    if (it && isHardwareRef(it.appId)) { it.appId = null; changed = true; }
  }
  return changed;
}
function withItemApps(entry) {
  if (!hasHardwareAppIds(entry)) return entry;
  return { ...entry, items: entry.items.map((it) => (it && isHardwareRef(it.appId) ? { ...it, appId: null } : it)) };
}

const ENTITY_RE = /&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/;
const rawManufacturer = (entry) => typeof entry?.manufacturer === 'string' && ENTITY_RE.test(entry.manufacturer);
const manufacturerName = (name) => (typeof name === 'string' && ENTITY_RE.test(name) ? decode(name) : name);

const MAKER_KNX_ID = 'M-00FA';
const OPENKNX_FROM = 0xA000, OPENKNX_TO = 0xAEFF, PRIVATE_FROM = 0xAF00, PRIVATE_TO = 0xAFFF;
const MAKER_OPENKNX = 'OpenKNX', MAKER_PRIVATE = 'Private';

function openKnxMaker(manufacturerId, appNumber) {
  if (String(manufacturerId ?? '').toUpperCase() !== MAKER_KNX_ID) return null;
  const n = typeof appNumber === 'number' ? appNumber : /^\d+$/.test(String(appNumber ?? '').trim()) ? Number(appNumber) : NaN;
  if (!Number.isInteger(n)) return null;
  if (n >= OPENKNX_FROM && n <= OPENKNX_TO) return MAKER_OPENKNX;
  return n >= PRIVATE_FROM && n <= PRIVATE_TO ? MAKER_PRIVATE : null;
}

const displayManufacturer = (manufacturerId, manufacturer, appNumber) =>
  openKnxMaker(manufacturerId, appNumber) ?? manufacturerName(manufacturer) ?? manufacturerId;

const displayManufacturerOf = (entry, app) =>
  displayManufacturer(entry?.manufacturerId, entry?.manufacturer, (app ?? entry?.apps?.[0])?.number);

const makerRank = (name) => (name === MAKER_OPENKNX ? 0 : name === MAKER_PRIVATE ? 1 : 2);
const compareMakers = (a, b) => makerRank(a) - makerRank(b) || String(a).localeCompare(String(b), 'de');

const makerSymbol = (name) => (name === MAKER_OPENKNX ? { image: 'openknx' } : name === MAKER_PRIVATE ? { icon: 'flask-outline' } : null);

const makerIconId = (manufacturerId) => {
  const m = /^M-([0-9A-F]{4})$/i.exec(String(manufacturerId ?? '').trim());
  return m ? m[1].toUpperCase() : null;
};

function catalogItemRefs(zip, itemId) {
  if (!itemId) return null;
  for (const e of zip.getEntries()) {
    if (!/(^|\/)Catalog\.xml$/i.test(entryPath(e))) continue;
    const text = zip.readAsText(e);
    if (!text.includes(itemId.replace(/&/g, '&amp;'))) continue;
    const hit = (function walk(sec) {
      for (const ci of kids(sec, 'CatalogItem')) if (ci.attrs.Id === itemId) return ci;
      for (const s of kids(sec, 'CatalogSection')) { const x = walk(s); if (x) return x; }
      return null;
    })(child(child(child(child(parseXml(text, { detach: true }), 'KNX'), 'ManufacturerData'), 'Manufacturer'), 'Catalog'));
    if (hit) return { productRefId: hit.attrs.ProductRefId ?? '', hardware2ProgramRefId: hit.attrs.Hardware2ProgramRefId ?? '' };
  }
  return null;
}

function hardwareProducts(zip, appId, hw = hardwareOf(zip)) {
  const out = [];
  for (const { manu } of hw) {
    for (const hw of kids(child(manu, 'Hardware'), 'Hardware')) {
      const products = kids(child(hw, 'Products'), 'Product');
      for (const hp of kids(child(hw, 'Hardware2Programs'), 'Hardware2Program')) {
        if (!kids(hp, 'ApplicationProgramRef').some((r) => r.attrs.RefId === appId)) continue;
        for (const p of products) {
          if (out.some((x) => x.productRefId === p.attrs.Id && x.hardware2ProgramRefId === hp.attrs.Id)) continue;
          out.push({ productRefId: p.attrs.Id, hardware2ProgramRefId: hp.attrs.Id, orderNumber: p.attrs.OrderNumber ?? '', text: p.attrs.Text ?? '', hardware: hw.attrs.Name ?? '', ...(/^(1|true)$/i.test(hw.attrs.IsCoupler ?? '') && { coupler: true }) });
        }
      }
    }
  }
  return out;
}

function hardwareHasAp2(zip, appId, hw = hardwareOf(zip)) {
  let found = false;
  for (const { manu } of hw) {
    for (const hw of kids(child(manu, 'Hardware'), 'Hardware')) {
      for (const hp of kids(child(hw, 'Hardware2Programs'), 'Hardware2Program')) {
        if (!kids(hp, 'ApplicationProgramRef').some((r) => r.attrs.RefId === appId)) continue;
        found = true;
        if (/^(1|true)$/i.test(hw.attrs.HasApplicationProgram2 ?? '')) return true;
      }
    }
  }
  return found ? false : null;
}

function hardware2Programs(zip, hw = hardwareOf(zip)) {
  const out = [];
  for (const { manu } of hw) {
    for (const h of kids(child(manu, 'Hardware'), 'Hardware')) {
      for (const hp of kids(child(h, 'Hardware2Programs'), 'Hardware2Program')) {
        out.push({ id: hp.attrs.Id ?? '', appIds: kids(hp, 'ApplicationProgramRef').map((r) => r.attrs.RefId).filter(Boolean), hasAp2: isTrue(h.attrs.HasApplicationProgram2) });
      }
    }
  }
  return out;
}
function pickHardware2Program(list, { h2pId = null, appId = null } = {}) {
  const fits = (x) => !appId || x.appIds.includes(appId);
  return (h2pId ? list.find((x) => x.id === h2pId && fits(x)) : null) ?? (appId ? list.find((x) => x.appIds.includes(appId)) : null) ?? null;
}
const hardware2ProgramOf = (zip, opts = {}, hw = hardwareOf(zip)) => pickHardware2Program(hardware2Programs(zip, hw), opts);

function hardwareNoPluginAppIds(zip, hw = hardwareOf(zip)) {
  const out = new Set();
  for (const { manu } of hw) {
    for (const h of kids(child(manu, 'Hardware'), 'Hardware')) {
      if (!/^(1|true)$/i.test(h.attrs.NoDownloadWithoutPlugin ?? '')) continue;
      for (const hp of kids(child(h, 'Hardware2Programs'), 'Hardware2Program')) for (const r of kids(hp, 'ApplicationProgramRef')) out.add(r.attrs.RefId);
    }
  }
  return out;
}
const hardwareNoDownloadWithoutPlugin = (zip, appId, hw = hardwareOf(zip)) => hardwareNoPluginAppIds(zip, hw).has(appId);

const flagOf = (v) => !/^(0|false)$/i.test(String(v ?? '').trim());
function hardwareFlagsOfProduct(zip, productRefId, hw = hardwareOf(zip)) {
  if (!productRefId) return null;
  for (const { manu } of hw) {
    for (const h of kids(child(manu, 'Hardware'), 'Hardware')) {
      if (!kids(child(h, 'Products'), 'Product').some((x) => x.attrs.Id === productRefId)) continue;
      const a = h.attrs;
      return {
        hasIndividualAddress: flagOf(a.HasIndividualAddress), downloadIndividualAddress: flagOf(a.DownloadIndividualAddress),
        hasApplicationProgram: flagOf(a.HasApplicationProgram), downloadApplicationProgram: flagOf(a.DownloadApplicationProgram), downloadApplicationProgram2: flagOf(a.DownloadApplicationProgram2),
        isCoupler: /^(1|true)$/i.test(a.IsCoupler ?? ''),
        ipEnabled: /^(1|true)$/i.test(a.IsIPEnabled ?? ''),
      };
    }
  }
  return null;
}

function hardware2ProgramMedia(zip, h2pId, hw = hardwareOf(zip)) {
  if (!h2pId) return null;
  for (const { manu } of hw) {
    for (const h of kids(child(manu, 'Hardware'), 'Hardware')) {
      for (const hp of kids(child(h, 'Hardware2Programs'), 'Hardware2Program')) {
        if (hp.attrs.Id === h2pId) return (hp.attrs.MediumTypes || '').split(/\s+/).filter(Boolean).map((m) => MEDIUM[m] ?? m);
      }
    }
  }
  return null;
}
const hardwareFlagFields = (a) => ({
  ...(!flagOf(a.HasIndividualAddress) && { hasIndividualAddress: false }), ...(!flagOf(a.DownloadIndividualAddress) && { downloadIndividualAddress: false }),
  ...(!flagOf(a.HasApplicationProgram) && { hasApplicationProgram: false }), ...(!flagOf(a.DownloadApplicationProgram) && { downloadApplicationProgram: false }),
  ...(isTrue(a.IsChoke) && { choke: true }), ...(isTrue(a.IsPowerLineSignalFilter) && { powerLineFilter: true }), ...(isTrue(a.IsCable) && { cable: true }), ...(isTrue(a.IsAccessory) && { accessory: true }),
});
function hardwareCouplerCapabilities(zip, appId, hw = hardwareOf(zip)) {
  let found = false;
  const out = new Set();
  for (const { manu } of hw) {
    for (const hw of kids(child(manu, 'Hardware'), 'Hardware')) {
      for (const hp of kids(child(hw, 'Hardware2Programs'), 'Hardware2Program')) {
        if (appId != null && !kids(hp, 'ApplicationProgramRef').some((r) => r.attrs.RefId === appId)) continue;
        found = true;
        for (const c of String(hp.attrs.CouplerCapabilities ?? '').split(/\s+/).filter(Boolean)) out.add(c);
      }
    }
  }
  return found ? [...out] : null;
}

function metaFields(meta, apps) {
  return {
    metaVersion: META_VERSION,
    manufacturer: meta.manufacturer,
    manufacturerId: meta.manufacturerId,
    ...(meta.schema && { schema: meta.schema }),
    items: meta.items,
    i18n: meta.i18n,
    apps: apps.map((a) => ({
      id: a.id, name: a.name, number: a.number, version: a.version, mask: a.mask, secure: !!a.secure,
      ...(a.secure && (a.cloudConnect || !(meta.schema < ETS6_SCHEMA)) && { cloudConnect: a.cloudConnect ?? null }),
      ipConfig: a.ipConfig === 'Custom' ? 'Custom' : 'Tool',
      downloadPlugin: a.downloadPlugin === true || (meta.noPluginApps ?? []).includes(a.id),
      hasAp2: (meta.ap2Apps ?? []).includes(a.id),
      languages: a.languages, defaultLanguage: a.defaultLanguage,
      tr: appNameTr(a),
      reconstructable: reconstructModeOf(a.options?.Reconstructable),
      ...(a.replaces?.length && { replaces: [...a.replaces] }),
      ...realCounts(a),
    })),
  };
}

function appNameTr(a) {
  const out = dict();
  for (const [lang, map] of Object.entries(a.tr ?? {})) {
    const text = map?.[a.id]?.Name;
    if (lang && text) out[lang] = text;
  }
  return out;
}

function realCounts(a) {
  let m = a;
  if (a.template) {
    try { m = instantiate(a, {}); } catch { m = a; }
  }
  return {
    params: new Set(Object.values(m.params).map((p) => p.pid)).size,
    coms: new Set(Object.values(m.coms).map((c) => c.oid)).size,
  };
}

const appKey = (manufacturerId, a) => `${manufacturerId}|${a.number}|${a.version}`;

function productKeys(manufacturerId, items, apps) {
  const byId = new Map((apps ?? []).map((a) => [a.id, a]));
  const keys = new Map();
  for (const it of items ?? []) {
    const a = byId.get(it.appId);
    if (a) keys.set(`${appKey(manufacturerId, a)}|${it.product?.orderNumber || it.name || it.id}`, it);
  }
  return keys;
}

function findSameVersion(index, fields, excludeId) {
  const mine = new Map((fields.apps ?? []).map((a) => [appKey(fields.manufacturerId, a), a.id]));
  const myProducts = productKeys(fields.manufacturerId, fields.items, fields.apps);
  const out = [];
  for (const entry of index) {
    if (entry.id === excludeId) continue;
    const shared = (entry.apps ?? []).filter((a) => mine.has(appKey(entry.manufacturerId, a)));
    if (!shared.length) continue;
    const pairs = shared.map((a) => [a.id, mine.get(appKey(entry.manufacturerId, a))]);
    const theirs = productKeys(entry.manufacturerId, entry.items, entry.apps);
    if (!theirs.size || !myProducts.size) {
      out.push({ entry, pairs, covered: shared.length === entry.apps.length, products: [] });
      continue;
    }
    const same = [...theirs].filter(([k]) => myProducts.has(k)).map(([, it]) => ({ id: it.id, name: it.name }));
    if (same.length) out.push({ entry, pairs, covered: same.length === theirs.size, products: same });
  }
  return out;
}

function fassungenOf(index, entry) {
  const out = [entry];
  if (!entry?.manufacturerId) return out;
  for (const other of index ?? []) {
    if (other.id === entry.id || other.manufacturerId !== entry.manufacturerId) continue;
    if (findSameVersion([entry], other, other.id)[0]?.covered) out.push(other);
  }
  return out;
}

function pickFassung(list, projectSchema) {
  const self = list[0];
  if (!self || etsClassOf(projectSchema) === null) return self ?? null;
  const rank = (f) => {
    const allowed = fassungAllowed(projectSchema, f);
    const n = Number(f.schema);
    const known = etsClassOf(f.schema) !== null;
    return [allowed ? 1 : 0, allowed && known && n === Number(projectSchema) ? 1 : 0, known ? n : -1, f.derivedFrom ? 0 : 1, f === self ? 1 : 0];
  };
  const better = (f, g) => {
    const x = rank(f);
    const y = rank(g);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return String(f.added ?? '') > String(g.added ?? '');
  };
  let best = self;
  for (const f of list.slice(1)) if (better(f, best)) best = f;
  if (!fassungAllowed(projectSchema, best)) return self;
  return best;
}

const fassungAllowed = (projectSchema, entry) => productSchemaAllowed(projectSchema, entry?.schema);

function planVersionCleanup(index) {
  const list = index ?? [];
  const known = (e) => etsClassOf(e.schema) !== null;
  const rankOf = (e) => [e.derivedFrom ? 0 : 1, known(e) ? 1 : 0, known(e) ? -Number(e.schema) : 0];
  const better = (a, b) => {
    const x = rankOf(a);
    const y = rankOf(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
    const da = String(a.added ?? '');
    const db = String(b.added ?? '');
    if (da !== db) return da > db;
    return String(a.id) > String(b.id);
  };
  const byApp = new Map();
  for (const e of list) {
    for (const a of e.apps ?? []) {
      const k = appKey(e.manufacturerId, a);
      if (!byApp.has(k)) byApp.set(k, []);
      byApp.get(k).push(e);
    }
  }
  const peersOf = (e) => {
    const out = new Set();
    for (const a of e.apps ?? []) for (const p of byApp.get(appKey(e.manufacturerId, a)) ?? []) if (p !== e) out.add(p);
    return out;
  };
  const memo = new Map();
  const covers = (p, e) => {
    const key = `${p.id}>${e.id}`;
    if (!memo.has(key)) memo.set(key, !!e.manufacturerId && e.manufacturerId === p.manufacturerId && !!findSameVersion([e], p, p.id)[0]?.covered);
    return memo.get(key);
  };
  const eligible = (p, e) => (e.derivedFrom ? true : !p.derivedFrom && known(p) && known(e) && covers(e, p));
  const keeperOf = new Map();
  for (const e of list) {
    let best = null;
    for (const p of peersOf(e)) if (better(p, e) && covers(p, e) && eligible(p, e) && (!best || better(p, best))) best = p;
    if (best) keeperOf.set(e, best);
  }
  const out = [];
  for (const [old, first] of keeperOf) {
    let keeper = first;
    while (keeperOf.has(keeper)) keeper = keeperOf.get(keeper);
    if (!covers(keeper, old) || !eligible(keeper, old)) continue;
    const pairs = findSameVersion([old], keeper, keeper.id)[0]?.pairs;
    if (pairs?.length) out.push({ old, keeper, pairs });
  }
  return out;
}

function applyVersionCleanup(index, plan) {
  const gone = new Set(plan.map((x) => x.old.id));
  const extra = new Map();
  for (const { old, keeper } of plan) if (!old.derivedFrom) extra.set(keeper, [...(extra.get(keeper) ?? []), old]);
  const next = index.filter((e) => !gone.has(e.id)).map((e) => {
    const reals = extra.get(e);
    if (!reals) return e;
    const merged = [...new Set([...(e.supersedes ?? []), ...(supersedesFor(reals, e.id) ?? [])])];
    return merged.length ? { ...e, supersedes: merged } : e;
  });
  return { index: next, gone, derived: plan.filter((x) => x.old.derivedFrom).map((x) => x.old) };
}

function stateMs(st) {
  const at = Date.parse(st?.changedAt ?? st?.savedAt ?? '');
  return Number.isFinite(at) ? at : -Infinity;
}

function latestStateIndex(states) {
  let best = -1;
  let bestAt = -Infinity;
  states.forEach((st, i) => {
    if (!st) return;
    const v = stateMs(st);
    if (best < 0 || v > bestAt) { best = i; bestAt = v; }
  });
  return best;
}

function movedAt(states, now = Date.now()) {
  const all = states.flatMap((st) => (st ? [Date.parse(st.changedAt ?? ''), Date.parse(st.savedAt ?? '')] : [])).filter(Number.isFinite);
  return new Date(Math.max(now, ...all.map((x) => x + 1))).toISOString();
}

function stateAt(st) {
  const ms = stateMs(st);
  return new Date(Number.isFinite(ms) ? ms : 0).toISOString();
}

function mapAppId(fromEntry, appId, toEntry) {
  if (!toEntry) return null;
  if ((toEntry.apps ?? []).some((a) => a.id === appId)) return appId;
  const from = (fromEntry?.apps ?? []).find((a) => a.id === appId);
  if (!from) return null;
  return (toEntry.apps ?? []).find((a) => String(a.number) === String(from.number) && String(a.version) === String(from.version))?.id ?? null;
}

function fassungSummary(list) {
  const known = list.filter((f) => etsClassOf(f.schema) !== null);
  const schemas = [...new Set(known.map((f) => Number(f.schema)))].sort((a, b) => a - b);
  const derived = {};
  for (const s of schemas) {
    const same = known.filter((f) => Number(f.schema) === s);
    if (same.every((f) => f.derivedFrom)) derived[s] = Number(same[0].derivedFrom.schema);
  }
  return { text: schemas.length ? schemas.join(' · ') : '?', schemas, derived };
}

const entrySummary = (entry) => ({
  id: entry.id, file: entry.file, added: entry.added,
  apps: (entry.apps ?? []).map((a) => ({ id: a.id, name: a.name, version: a.version })),
});

const conflictSummary = (hit) => ({ ...entrySummary(hit.entry), products: hit.products ?? [] });

const supersededBy = (index, id) => index.find((e) => Array.isArray(e.supersedes) && e.supersedes.includes(id)) ?? null;

function supersedesFor(dropped, newId) {
  const ids = [...new Set(dropped.flatMap((e) => [e.id, ...(Array.isArray(e.supersedes) ? e.supersedes : [])]))].filter((x) => x !== newId);
  return ids.length ? ids : undefined;
}

function remapState(state, fromAppId, toAppId) {
  if (!state || fromAppId === toAppId) return state;
  return JSON.parse(JSON.stringify(state).split(fromAppId + '_').join(toAppId + '_'));
}

function appHeads(zip, want = ['replaces', 'names', 'reconstructable', 'ipConfig']) {
  const w = new Set(want);
  const out = { replaces: dict(), names: dict(), reconstructable: dict(), ipConfig: dict(), downloadPlugin: dict(), cloudConnect: dict() };
  for (const e of zip.getEntries()) {
    if (!/(^|\/)M-[0-9A-F]{4}_A-[^/]*\.xml$/i.test(entryPath(e))) continue;
    const text = zip.readAsText(e);
    if (w.has('replaces') || w.has('ipConfig') || w.has('reconstructable') || w.has('downloadPlugin') || w.has('cloudConnect')) {
      const tag = /<ApplicationProgram\s[^>]*>/.exec(text)?.[0] ?? '';
      const id = /\sId="([^"]+)"/.exec(tag)?.[1];
      if (id && w.has('replaces')) {
        const rv = /\sReplacesVersions="([^"]*)"/.exec(tag)?.[1] ?? '';
        out.replaces[id] = rv.trim().split(/\s+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 0);
      }
      if (id && w.has('downloadPlugin') && /\sEtsDownloadPlugin="\s*[^"\s][^"]*"/.test(text)) out.downloadPlugin[id] = true;
      const cloud = w.has('cloudConnect') ? /\sCloudConnect="(Peer|Broker)"/.exec(tag)?.[1] : null;
      if (id && cloud) out.cloudConnect[id] = cloud;
      if (id && w.has('ipConfig')) out.ipConfig[id] = /\sIPConfig="Custom"/.test(tag) ? 'Custom' : 'Tool';
      if (id && w.has('reconstructable')) {
        const opt = /<Options\s[^>]*>/.exec(text)?.[0] ?? '';
        out.reconstructable[id] = reconstructModeOf(/\sReconstructable="([^"]*)"/.exec(opt)?.[1]);
      }
    }
    if (w.has('names')) {
      const ids = [...text.matchAll(/<ApplicationProgram\s[^>]*>/g)].map((m) => /\sId="([^"]+)"/.exec(m[0])?.[1]).filter(Boolean);
      for (const id of ids) out.names[id] ??= dict();
      const langs = [...text.matchAll(/<Language\s[^>]*Identifier="([^"]+)"[^>]*>/g)];
      langs.forEach((m, i) => {
        const part = text.slice(m.index, i + 1 < langs.length ? langs[i + 1].index : text.length);
        for (const id of ids) {
          if (!part.includes(`RefId="${id}"`)) continue;
          const el = new RegExp(`<TranslationElement\\s[^>]*RefId="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"(?:[^>]*[^/>])?>[\\s\\S]*?</TranslationElement>`).exec(part);
          if (!el) continue;
          const node = parseXml(el[0]);
          const te = child(node, 'TranslationElement') ?? node;
          const name = kids(te, 'Translation').find((t) => t.attrs.AttributeName === 'Name')?.attrs.Text;
          if (name) out.names[id][m[1]] = name;
        }
      });
    }
  }
  return out;
}

const replacesInZip = (zip) => appHeads(zip, ['replaces']).replaces;
const appNamesInZip = (zip) => appHeads(zip, ['names']).names;
const reconstructableInZip = (zip) => appHeads(zip, ['reconstructable']).reconstructable;
const ipConfigInZip = (zip) => appHeads(zip, ['ipConfig']).ipConfig;

function schemaInZip(zip, hw = null) {
  let schema = null;
  for (const x of hw ?? []) schema = Math.max(schema ?? 0, x.schema ?? 0) || null;
  for (const e of zip.getEntries()) {
    if (!(hw ? /(^|\/)Catalog\.xml$/i : /(^|\/)(Catalog|Hardware)\.xml$/i).test(entryPath(e))) continue;
    schema = Math.max(schema ?? 0, schemaOf(zip.readAsText(e)) ?? 0) || null;
  }
  return schema;
}
const hasSchema = (entry) => typeof entry?.schema === 'number';
function fillSchema(entry, zip) {
  if (hasSchema(entry)) return false;
  const schema = schemaInZip(zip);
  if (!schema) return false;
  entry.schema = schema;
  return true;
}
const withSchema = (entry, schema) => (!schema || hasSchema(entry) ? entry : { ...entry, schema });

const hasSegmentCoupler = (entry) => (entry?.items ?? []).every((it) => it && typeof it.segmentCoupler === 'boolean');
function segmentCouplerInZip(zip, meta = readMeta(zip)) {
  return Object.fromEntries(meta.items.map((it) => [it.id, !!it.segmentCoupler]));
}
function fillSegmentCoupler(entry, zip) {
  if (hasSegmentCoupler(entry)) return false;
  const flags = segmentCouplerInZip(zip);
  for (const it of entry.items ?? []) if (it && typeof it.segmentCoupler !== 'boolean') it.segmentCoupler = !!flags[it.id];
  return true;
}
function withSegmentCoupler(entry, flags) {
  if (!flags || hasSegmentCoupler(entry)) return entry;
  return { ...entry, items: entry.items.map((it) => (it && typeof it.segmentCoupler !== 'boolean' ? { ...it, segmentCoupler: !!flags[it.id] } : it)) };
}

function securityProxyInZip(zip, meta = readMeta(zip, hardwareOf(zip))) {
  return Object.fromEntries(meta.items.filter((it) => it.securityProxy === true).map((it) => [it.id, true]));
}
function withSecurityProxy(entry, ids) {
  if (!ids || !Object.keys(ids).length) return entry;
  return { ...entry, items: entry.items.map((it) => (it && ids[it.id] && it.securityProxy !== true ? { ...it, securityProxy: true } : it)) };
}
const needsSecurityProxy = (entry) => (entry?.items ?? []).some((it) => it?.product?.coupler === true && it.securityProxy !== true);

function rfInZip(zip, meta = readMeta(zip, hardwareOf(zip))) {
  return Object.fromEntries(meta.items.filter((it) => it.rf).map((it) => [it.id, it.rf]));
}
function withRf(entry, byId) {
  if (!byId || !Object.keys(byId).length) return entry;
  return { ...entry, items: entry.items.map((it) => (it && byId[it.id] && !it.rf ? { ...it, rf: structuredClone(byId[it.id]) } : it)) };
}
const needsRf = (entry) => (entry?.items ?? []).some((it) => it && !it.rf && (it.medium ?? []).includes('RF'));

const DERIVED_FIELDS = new Set(['metaVersion', 'manufacturer', 'manufacturerId', 'schema', 'items', 'i18n', 'apps']);

const metaStale = (entry) => entry?.metaVersion !== META_VERSION;

function ownAppsOnly(entry) {
  const ids = new Set((entry?.apps ?? []).map((a) => a?.id));
  return (entry?.items ?? []).every((it) => ids.has(it?.appId));
}

function rebuiltEntry(entry, fields) {
  const out = {};
  for (const [k, v] of Object.entries(entry)) if (!DERIVED_FIELDS.has(k)) out[k] = v;
  return { ...out, ...fields };
}

const hasAppNames = (entry) => (entry.apps ?? []).every((a) => a && typeof a.tr === 'object' && a.tr !== null);
const hasReconstructable = (entry) => (entry.apps ?? []).every((a) => a && typeof a.reconstructable === 'string');
const hasDownloadPlugin = (entry) => (entry.apps ?? []).every((a) => a && typeof a.downloadPlugin === 'boolean');
const needsCloudConnect = (entry) => !(entry.schema < ETS6_SCHEMA) && (entry.apps ?? []).some((a) => a?.secure && a.cloudConnect === undefined);
const hasIpConfig = (entry) => (entry.apps ?? []).every((a) => a && typeof a.ipConfig === 'string');

function fillI18n(entry, zip) {
  let changed = fixItemApps(entry);
  if (rawManufacturer(entry)) {
    entry.manufacturer = decode(entry.manufacturer);
    changed = true;
  }
  if (!entry.i18n) {
    entry.i18n = readMeta(zip).i18n;
    changed = true;
  }
  if (!hasAppNames(entry)) {
    const names = appNamesInZip(zip);
    for (const a of entry.apps ?? []) {
      if (!a || (typeof a.tr === 'object' && a.tr !== null)) continue;
      a.tr = { ...names[a.id] };
      changed = true;
    }
  }
  return changed;
}

function fillReconstructable(entry, zip) {
  if (hasReconstructable(entry)) return false;
  const modes = reconstructableInZip(zip);
  for (const a of entry.apps ?? []) {
    if (!a || typeof a.reconstructable === 'string') continue;
    a.reconstructable = modes[a.id] ?? 'unset';
  }
  return true;
}

function fillIpConfig(entry, zip) {
  if (hasIpConfig(entry)) return false;
  const modes = ipConfigInZip(zip);
  for (const a of entry.apps ?? []) {
    if (!a || typeof a.ipConfig === 'string') continue;
    a.ipConfig = modes[a.id] ?? 'Tool';
  }
  return true;
}

function withIpConfig(entry, modes) {
  if (!modes || hasIpConfig(entry)) return entry;
  return { ...entry, apps: entry.apps.map((a) => (a && typeof a.ipConfig !== 'string' ? { ...a, ipConfig: modes[a.id] ?? 'Tool' } : a)) };
}

function withDownloadPlugin(entry, ids) {
  if (!ids || hasDownloadPlugin(entry)) return entry;
  return { ...entry, apps: entry.apps.map((a) => (a && typeof a.downloadPlugin !== 'boolean' ? { ...a, downloadPlugin: ids[a.id] === true } : a)) };
}
function downloadPluginIn(zip, heads = null, hw = undefined) {
  const out = { ...(heads ?? appHeads(zip, ['downloadPlugin'])).downloadPlugin };
  for (const id of hardwareNoPluginAppIds(zip, hw)) out[id] = true;
  return out;
}

function withAppNames(entry, names) {
  if (!names || hasAppNames(entry)) return entry;
  return { ...entry, apps: entry.apps.map((a) => (a && (typeof a.tr !== 'object' || a.tr === null) ? { ...a, tr: { ...names[a.id] } } : a)) };
}

function withReconstructable(entry, modes) {
  if (!modes || hasReconstructable(entry)) return entry;
  return { ...entry, apps: entry.apps.map((a) => (a && typeof a.reconstructable !== 'string' ? { ...a, reconstructable: modes[a.id] ?? 'unset' } : a)) };
}

function localizeCatalog(entries, want = 'de-DE') {
  if (!Array.isArray(entries)) return entries;
  const sections = new Map();
  const byAge = [...entries].sort((a, b) => String(a.added ?? '').localeCompare(String(b.added ?? '')));
  for (const e of byAge) {
    for (const [id, s] of Object.entries(e.i18n?.sections ?? {})) {
      const m = sections.get(id) ?? { tr: {} };
      const tr = { ...s.tr };
      if (s.name && s.lang && !tr[s.lang]) tr[s.lang] = s.name;
      sections.set(id, { name: s.name || m.name, lang: s.name ? s.lang : m.lang, tr: { ...m.tr, ...tr } });
    }
  }
  const title = (id) => { const s = sections.get(id); return pickText(s.name, s, want); };
  return entries.map((e) => {
    const ii = e.i18n?.items;
    if (!ii || !Array.isArray(e.items)) return e;
    const raw = dict();
    const items = e.items.map((it) => {
      const t = ii[it.id];
      if (!t) return it;
      const name = t.name ?? it.name;
      const text = t.product?.text ?? it.product?.text;
      raw[it.id] = { ...t, ...(name !== undefined && { name }), ...(t.product && text !== undefined && { product: { ...t.product, text } }) };
      const sectionPath = Array.isArray(t.sections) && t.sections.every((id) => sections.has(id)) ? t.sections.map(title) : it.sectionPath;
      return {
        ...it, name: pickText(name, t, want), section: sectionPath?.join(' / ') ?? it.section, sectionPath,
        product: it.product && t.product ? { ...it.product, text: pickText(text, t.product, want) } : it.product,
      };
    });
    return { ...e, items, i18n: { ...e.i18n, items: { ...ii, ...raw } } };
  });
}

function itemName(entry, item, want) {
  const t = entry?.i18n?.items?.[item?.id];
  return t ? pickText(t.name ?? item.name, t, want) : item?.name;
}

function localizeProjectDevices(project, entries, want = 'de-DE') {
  if (!Array.isArray(project?.devices) || !Array.isArray(entries)) return project;
  let changed = false;
  const devices = project.devices.map((dv) => {
    const raw = dv?.product?.text;
    if (dv?.name || !raw) return dv;
    const list = entries.filter((e) => e?.id === dv.pid);
    for (const e of list.length ? list : entries) {
      const tr = e?.i18n?.items;
      const rawOf = (it) => tr?.[it.id]?.product?.text ?? it.product?.text;
      const orderOk = (x) => !dv.product.orderNumber || !x.product?.orderNumber || x.product.orderNumber === dv.product.orderNumber;
      const items = e?.items ?? [];
      const it = items.find((x) => (dv.product.itemId ? x.id === dv.product.itemId : x.appId === dv.appId && rawOf(x) === raw && orderOk(x)))
        ?? (dv.product.itemId || !dv.product.orderNumber ? undefined : items.find((x) => x.appId === dv.appId && x.product?.orderNumber === dv.product.orderNumber));
      const pt = it && tr?.[it.id]?.product;
      if (!pt) continue;
      const text = pickText(rawOf(it), pt, want);
      if (text && text !== raw) { changed = true; return { ...dv, product: { ...dv.product, text } }; }
      break;
    }
    return dv;
  });
  return changed ? { ...project, devices } : project;
}

export {
  META_VERSION, readMeta, metaFields, realCounts, findSameVersion, planVersionCleanup, applyVersionCleanup, latestStateIndex, movedAt, stateAt, fassungenOf, pickFassung, fassungAllowed, mapAppId, fassungSummary, entrySummary, conflictSummary, supersededBy, supersedesFor, remapState,
  metaStale, ownAppsOnly, rebuiltEntry, fillI18n, pickText, localizeCatalog, localizeProjectDevices, itemName, replacesInZip, appHeads, hardwareOf, appNameTr, appNamesInZip, appName, withAppNames, hasAppNames,
  securityProxyInZip, withSecurityProxy, needsSecurityProxy, rfInZip, withRf, needsRf, reconstructableInZip, withReconstructable, hasReconstructable, fillReconstructable, ipConfigInZip, hasIpConfig, fillIpConfig, withIpConfig, needsCloudConnect, schemaInZip, hasSchema, fillSchema, withSchema, hasSegmentCoupler, segmentCouplerInZip, fillSegmentCoupler, withSegmentCoupler, manufacturerName, openKnxMaker, displayManufacturer, displayManufacturerOf, makerSymbol, makerIconId, compareMakers, MAKER_OPENKNX, MAKER_PRIVATE, catalogItemRefs, hasHardwareAppIds, fixItemApps, withItemApps, hardwareProducts, hardwareHasAp2, hardware2Programs, pickHardware2Program, hardware2ProgramOf, isPeiProgramXml, primaryAppId, peiInZip, hardwareCouplerCapabilities, hardwareNoDownloadWithoutPlugin, hardwareNoPluginAppIds, hardwareFlagsOfProduct, hardware2ProgramMedia, hasDownloadPlugin, withDownloadPlugin, downloadPluginIn,
};
