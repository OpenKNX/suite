import { deviceLine } from '../../../shared/core/topology.js';
import { KnxprojError, readKnxprojXml } from '../../../shared/core/knxproj-read.js';
import { readProductData } from '../../../shared/core/knxproj-products.js';
import { hardwareFlagsOfProduct, hardwareOf } from '../../../shared/core/meta.js';
import { ETS6_SCHEMA } from '../../../shared/core/schema-caps.js';
import { validNamespace } from '../../../shared/core/project-tags.js';
import { parseXml } from '../../../shared/core/xml.js';
import { StoreError } from './projects/base.js';
import { validEtsSchema } from './projects/checks.js';
import { mapStable } from './projects/derive.js';

const MAKER_RE = /^M-[0-9A-Fa-f]{4}/;

const makersOf = (D) => [D.productRefId, D.hardware2ProgramRefId, D.appId].map((id) => MAKER_RE.exec(id ?? '')?.[0]).filter(Boolean);

export function standModel(texts) {
  try {
    return readKnxprojXml(texts);
  } catch (e) {
    if (e instanceof KnxprojError) throw new StoreError(400, e.text, { code: 'format' }, e.params);
    throw e;
  }
}

export function standSchema(model) {
  const { namespace, version } = model.schema ?? {};
  return validNamespace(namespace) && validEtsSchema(version) ? version : ETS6_SCHEMA;
}

const addressKey = (a) => a.split('.').reduce((n, x) => n * 256 + Number(x), 0);
const byAddress = (a, b) => (a.address === null) - (b.address === null) || (a.address === null ? 0 : addressKey(a.address) - addressKey(b.address)) || a.name.localeCompare(b.name);

export function standDevices(model, hardwareText) {
  const makers = new Set((model.installations[0]?.devices ?? []).flatMap(makersOf));
  const texts = new Map();
  for (const m of makers) { const text = hardwareText(m); if (text) texts.set(`${m}/Hardware.xml`, text); }
  const pd = readProductData({
    names: [...texts.keys()], has: (n) => texts.has(n), text: (n) => texts.get(n), master: null,
    manufacturers: [...texts.keys()].map((file) => ({ id: file.split('/')[0], files: [file], signature: null })),
  });
  const views = new Map();
  const viewOf = (name) => {
    let v = views.get(name);
    if (!v) {
      const entry = { entryName: name, isDirectory: false, getData: () => Buffer.from(texts.get(name), 'utf8') };
      const zip = { getEntries: () => [entry], getEntry: (n) => (n === name ? entry : null), readAsText: (x) => x.getData().toString('utf8'), readFile: (x) => x.getData() };
      v = { zip, hw: hardwareOf(zip) };
      views.set(name, v);
    }
    return v;
  };
  const noAddress = (productRefId) => {
    const name = `${MAKER_RE.exec(productRefId ?? '')?.[0]}/Hardware.xml`;
    if (!texts.has(name)) return false;
    try { const v = viewOf(name); return hardwareFlagsOfProduct(v.zip, productRefId, v.hw)?.hasIndividualAddress === false; } catch { return false; }
  };

  const s = mapStable(model, (D) => pd.deviceApp(D, new Map()));
  const source = new Map((model.installations[0]?.devices ?? []).map((D) => [D.id, D]));
  const devices = [];
  const apps = new Map();
  for (const { device: d, ets } of s.devices) {
    const address = d.address || null;
    if (!address && noAddress(d.product?.productRefId)) continue;
    const D = source.get(ets.id);
    devices.push({ id: ets.id, address, name: d.name ?? '', product: d.product?.text || d.product?.orderNumber || '', line: deviceLine(d) });
    apps.set(ets.id, [...new Set([...(pd.h2p.get(D?.hardware2ProgramRefId)?.appIds ?? []), D?.appId].filter(Boolean))]);
  }
  return { devices: devices.sort(byAddress), apps };
}

export function deviceSplicer(text) {
  const found = [];
  const walk = (el) => {
    for (const c of el.children ?? []) {
      if (c.name === 'DeviceInstance') found.push({ id: c.attrs.Id, address: c.attrs.Address, parent: el, start: c.span.start, end: c.span.end });
      else walk(c);
    }
  };
  walk(parseXml(text, { spans: true }));
  return {
    only(deviceId) {
      const at = found.findIndex((x) => x.id === deviceId);
      const mine = found[at];
      const keep = (x, i) => x === mine || (i < at && mine.address !== undefined && x.parent === mine.parent && x.address === mine.address);
      let out = '';
      let last = 0;
      found.forEach((x, i) => {
        if (keep(x, i)) return;
        out += text.slice(last, x.start);
        last = x.end;
      });
      return out + text.slice(last);
    },
  };
}
