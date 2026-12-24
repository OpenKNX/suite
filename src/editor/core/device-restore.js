
export function matchLinks(links, sourceGas, targetGas) {
  const sources = new Map(sourceGas.map((g) => [g.id, g]));
  const targets = new Map(targetGas.map((g) => [g.full, g]));
  const matched = new Map();
  const out = {};
  const renamed = [];
  const skipped = [];
  const match = (source) => {
    const { full, name } = source;
    if (matched.has(full)) return matched.get(full);
    const target = targets.get(full);
    const reason = !target ? 'missing' : (target.dpt || '') !== (source.dpt || '') ? 'dpt' : null;
    if (reason) skipped.push({ full, name, reason });
    else if (target.name !== name) renamed.push({ full, from: name, to: target.name });
    const id = reason ? null : target.id;
    matched.set(full, id);
    return id;
  };
  for (const [com, ids] of Object.entries(links ?? {})) {
    const list = ids.flatMap((id) => (sources.has(id) ? match(sources.get(id)) ?? [] : []));
    if (list.length) out[com] = list;
  }
  return { links: out, total: matched.size, possible: matched.size - skipped.length, renamed, skipped };
}

export function sendingChanges(links, matched, sourceGas, targetGas) {
  const sources = new Map(sourceGas.map((g) => [g.id, g]));
  const targets = new Map(targetGas.map((g) => [g.id, g]));
  return Object.entries(links ?? {}).flatMap(([com, ids]) => {
    const from = sources.get(ids.find((id) => sources.has(id)));
    const to = targets.get(matched[com]?.[0]);
    return from && to && from.full !== to.full ? [{ com, from: { full: from.full, name: from.name }, to: { full: to.full, name: to.name } }] : [];
  });
}

export function sameElement(kind, a, b) {
  if (!Number.isInteger(a?.puid) || !Number.isInteger(b?.puid)) return !!a?.id && a.id === b?.id;
  if (a.puid !== b.puid) return false;
  if (kind === 'T' && !a.id && !b.id) return true;
  const number = (id) => new RegExp(`(?:^|_)${kind}-(\\d+)$`).exec(id ?? '')?.[1];
  return number(a.id) !== undefined && number(a.id) === number(b.id);
}

const hexOf = (s) => { const x = String(s ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase(); return /[1-9a-f]/.test(x) ? x : null; };
const serialOf = (s) => (s && !/^A+=*$/.test(s) ? s : null);
export function sameHardware(a, b) {
  const [x, y] = [serialOf(a.serial), serialOf(b.serial)];
  if (x && y && x !== y) return false;
  return ['uniqueId', 'mac'].some((k) => hexOf(a[k]) !== null && hexOf(a[k]) === hexOf(b[k]));
}

export function originalOf(device, devices) {
  const serial = device.serialNumber?.toUpperCase();
  return devices.find((d) => sameElement('DI', device.ets, d.ets))
    || (serial && devices.find((d) => d.serialNumber?.toUpperCase() === serial))
    || null;
}
