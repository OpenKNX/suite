import { gaIndex } from '../../../core/reconstruct-groups.js';
import { matchLinks, originalOf, sameElement, sameHardware, sendingChanges } from '../../../core/device-restore.js';
import { canHoldDevices, findSpace, walk } from '../../../../shared/core/buildings.js';
import { passwordFlags } from '../../../../shared/core/device-security.js';
import { channelsOfFunction, tradeOfDevice, walkFunctions, walkTrades } from '../../../../shared/core/functions.js';
import { N_ } from '../../../../shared/core/i18n.js';
import { resolveModelKey } from '../../../../shared/core/id-zeros.js';
import { isCp437Name } from '../../../../shared/core/knxproj-container.js';
import { readKnxprod } from '../../../../shared/core/knxprod.js';
import { catalogItemRefs, findSameVersion, hardwareFlagsOfProduct, metaFields, readMeta } from '../../../../shared/core/meta.js';
import { addressOwner, deviceCopy, deviceLine, findLine, findSegment, isReservedAddress, lineOf } from '../../../../shared/core/topology.js';
import { parseObjectPath } from '../../../../shared/core/todo-path.js';
import { assignTunnelAddresses, syncTunnelFields, TUNNEL_ADDRESS_MAX, TUNNEL_ADDRESS_MIN, tunnelNumbersMandatory, tunnelsOf } from '../../../../shared/core/tunnels.js';
import { child } from '../../../../shared/core/xml.js';
import { normPath } from '../../../../shared/core/zip-path.js';
import { rawZipEntry, readZipDirectory } from '../../knxproj/container.js';
import { writeZip } from '../../knxproj/zip-write.js';
import { now, StoreError } from './base.js';
import { checkAddress, checkLineTarget } from './checks.js';
import { late } from './ctx.js';
import { MASTER_NAME } from './product-folder.js';
import { narrowKnxprod } from './product-narrow.js';
import { zipView } from './product-store.js';

const FIELDS = ['status', 'rfRetransmitter', 'unicastBroadcastBlocking'];
const needsZero = (coupler, sd) => coupler && (!sd.address || sd.address.endsWith('.0'));
const given = (v) => v !== undefined && v !== null && v !== '';
const TUNNEL = 'tunnel:';

const gasOf = (p) => [...gaIndex(p.groupAddresses)].map(([full, { id, node }]) => ({ id, full, dpt: node.dpt, name: node.name ?? '', ets: node.ets?.id }));
const todoDevice = ({ objectPath }) => { const [, , , art, device] = parseObjectPath(objectPath).segments; return art === 'Area' && device ? device : null; };
const elementOf = (root, id) => { if (root.attrs?.Id === id) return root; for (const c of root.children ?? []) { const hit = elementOf(c, id); if (hit) return hit; } return null; };
const elementsOf = (root, name, out = []) => { if (root.name === name) out.push(root); else for (const c of root.children ?? []) elementsOf(c, name, out); return out; };
const hardwareOf = (el) => ({ uniqueId: el.attrs.UniqueId, mac: child(el, 'IPConfig')?.attrs.MACAddress, serial: el.attrs.SerialNumber });
const otherVersion = (name) => new StoreError(409, N_('Das Produkt „{name}“ steht im Projektkatalog in einer anderen Fassung als im Sicherungsstand. Es wurde nichts geändert.'), { code: 'productOtherVersion' }, { name });

export function createDeviceRestore(ctx) {
  const { assertFreeAddress, autoGroupKeys, appContent, checkpoint, copyView, folderFiles, gasAffected, keysInUse, noteDerivedFrom, placeCopy, productView, rawCertificateList, rawTree, readIndexShared, readProject, readProjectShared, rollbackRawFiles, saveProject, snapshotRawFiles, stageProducts, withCertificates, withoutImage, writePasswordOverrides, writeView, xmlStageSecure } = late(ctx, 'assertFreeAddress', 'autoGroupKeys', 'appContent', 'checkpoint', 'copyView', 'folderFiles', 'gasAffected', 'keysInUse', 'noteDerivedFrom', 'placeCopy', 'productView', 'rawCertificateList', 'rawTree', 'readIndexShared', 'readProject', 'readProjectShared', 'rollbackRawFiles', 'saveProject', 'snapshotRawFiles', 'stageProducts', 'withCertificates', 'withoutImage', 'writePasswordOverrides', 'writeView', 'xmlStageSecure');

  function sourceDevice(prj, source, dev) {
    const { ctx: c, prj: sprj } = ctx.sourceInside(prj, source, dev);
    const sp = c.readProjectShared(sprj);
    const sd = sp.devices.find((d) => d.ets?.id === dev);
    if (!sd) throw new StoreError(404, 'Gerät nicht gefunden.');
    return { c, sprj, sp, sd };
  }

  function linksFor(p, { sp, sd }) {
    const tunnels = tunnelsOf(sd).flatMap((x, i) => (x.groups?.length ? [[`${TUNNEL}${i}`, x.groups]] : []));
    return matchLinks({ ...sd.links, ...Object.fromEntries(tunnels) }, gasOf(sp), gasOf(p));
  }

  function sendingFor(p, { c, sprj, sp, sd }, matched) {
    const list = sendingChanges(sd.links, matched.links, gasOf(sp), gasOf(p));
    if (!list.length) return list;
    const models = c.deviceModels(sprj, sp);
    return list.map(({ com, ...x }) => ({ com: c.comFacts(models, sd, com).label, ...x }));
  }
  function knownComs({ c, sprj, sp, sd }, coms) {
    const model = coms && Object.keys(coms).length ? c.deviceModels(sprj, sp)(sd)?.model : null;
    return model ? Object.fromEntries(Object.entries(coms).filter(([ref]) => resolveModelKey(model.coms, `${sd.appId}_${ref}`))) : coms;
  }
  const todosFor = ({ sp, sd }) => (sd.ets?.id ? (sp.todos ?? []).filter((t) => todoDevice(t) === sd.ets.id).map((t) => t.description ?? '') : []);

  function missingProducts(prj, { c, sprj, sd }) {
    const theirs = c.readIndexShared(sprj);
    const own = theirs.find((e) => e.id === sd.pid);
    if (!own) throw new StoreError(409, N_('Das Produkt des Geräts fehlt im Sicherungsstand – das Gerät lässt sich nicht übernehmen.'), { code: 'sourceProduct' });
    const index = readIndexShared(prj);
    const out = [];
    for (const entry of [own, ...theirs.filter((e) => c.ap2Uses(sprj, sd, e))]) {
      const name = sd.product?.text || entry.apps?.[0]?.name || entry.id;
      if (!index.some((e) => e.id === entry.id)) {
        if (findSameVersion(index, entry).length) throw otherVersion(name);
        out.push({ entry });
        continue;
      }
      for (const a of entry.apps ?? []) if (appContent(prj, entry.id, a.id)?.hash !== c.appContent(sprj, entry.id, a.id)?.hash) throw otherVersion(name);
      const ref = entry === own ? sd.product?.productRefId : null;
      if (!ref || hardwareFlagsOfProduct(productView(prj, entry.id), ref)) continue;
      const view = c.productView(sprj, entry.id);
      if (!hardwareFlagsOfProduct(view, ref)) continue;
      const only = (entry.items ?? []).find((i) => catalogItemRefs(view, i.id)?.productRefId === ref)?.id;
      out.push({ entry, ...(only && { only }) });
    }
    return out;
  }
  function stageMissing(prj, { c, sprj }, missing) {
    if (!missing.length) return null;
    c.completeProducts(sprj);
    const theirs = c.readIndexShared(sprj);
    missing = missing.map((m) => ({ ...m, entry: theirs.find((e) => e.id === m.entry.id) }));
    const skip = new Set(folderFiles(prj).has(MASTER_NAME) ? [MASTER_NAME] : []);
    const files = [];
    for (const { entry } of missing) {
      const buffer = c.buildKnxprod(sprj, entry.id);
      for (const e of readZipDirectory(buffer)) {
        const name = normPath(e.name);
        if (e.dir || skip.has(name)) continue;
        skip.add(name);
        files.push({ name: e.name, cp437: isCp437Name(e), raw: rawZipEntry(buffer, e) });
      }
    }
    const whole = writeZip(files);
    const all = readKnxprod(whole, { assets: false });
    const { items } = metaFields(readMeta(zipView(whole)), all);
    const appIds = missing.flatMap(({ entry }) => (entry.apps ?? []).map((a) => a.id));
    const loose = missing.flatMap(({ entry }) => (entry.apps?.length ? [] : (entry.items ?? []).map((i) => i.id)));
    const only = missing.length === 1 ? missing[0].only : undefined;
    const buffer = narrowKnxprod(whole, { apps: appIds, items: loose, ...(only && { only }) }, items);
    return stageProducts(prj, { index: readIndexShared(prj), added: { buffer, apps: all.filter((a) => appIds.includes(a.id)), schema: missing[0].entry.schema, restore: true }, appInUse: () => true });
  }

  function checkTarget(p, from, { address: wanted, line: wantedLine }) {
    const { c, sprj, sd } = from;
    if (given(wanted) === given(wantedLine)) throw new StoreError(400, 'Entweder Adresse oder Linie angeben.');
    const address = given(wanted) ? checkAddress(wanted) : null;
    const line = address ? lineOf(address) : checkLineTarget(wantedLine);
    if (c.hasNoAddress(sprj, sd.pid, sd.product?.productRefId)) throw new StoreError(400, 'Dieses Produkt hat keine physikalische Adresse.');
    const target = findLine(p.topology, line);
    if (!target) throw new StoreError(404, 'Linie {line} gibt es nicht.', {}, { line });
    if (address) checkParticipant(p, from, address);
    const segment = segmentFor(target, from, line);
    c.checkMediumFits(sprj, p, sd, line, segment);
    return { address, line, segment };
  }
  function checkParticipant(p, { c, sprj, sd }, address) {
    assertFreeAddress(p, address);
    const coupler = c.isCouplerProduct(sprj, sd);
    if (!coupler && !sd.address?.endsWith('.0') && address.endsWith('.0')) throw new StoreError(409, N_('Teilnehmer 0 ist Kopplern vorbehalten.'), { code: 'participantZero' });
    const line = lineOf(address);
    if (needsZero(coupler, sd) && !line.startsWith('0.') && !address.endsWith('.0')) {
      throw new StoreError(409, N_('Ein Koppler braucht die Teilnehmeradresse 0 seiner Linie ({address}).'), { code: 'couplerAddress' }, { address: `${line}.0` });
    }
  }
  function targetLines(p, from) {
    const { c, sprj, sd } = from;
    if (c.hasNoAddress(sprj, sd.pid, sd.product?.productRefId)) return [];
    const all = p.topology.areas.flatMap((area) => [[`${area.address}.0`, area], ...area.lines.map((l) => [`${area.address}.${l.address}`, l])]);
    const fits = c.mediumFitter(sprj, sd);
    return all.filter(([line, target]) => fits(p, line, segmentFor(target, from, line))).map(([line]) => line);
  }
  function segmentFor(target, { sp, sd }, line) {
    if (!sd.segment || deviceLine(sd) !== line) return null;
    const was = findSegment(findLine(sp.topology, line), sd.segment);
    return (target.segments ?? []).find((s) => sameElement('S', was?.ets, s.ets))?.number ?? null;
  }
  function spaceFor(p, sp, id) {
    const from = findSpace(sp.buildings, id)?.space;
    let hit = null;
    walk(p.buildings, (s) => { if (!hit && sameElement('BP', from?.ets, s.ets)) hit = s; });
    return hit && canHoldDevices(hit.type) ? hit.id : null;
  }
  function placeInTrade(p, { sp, sd }, id) {
    const from = tradeOfDevice(sp.trades, sd.id);
    if (!from) return null;
    let hit = null;
    walkTrades(p.trades, (t) => { if (!hit && sameElement('T', from.ets, t.ets)) hit = t; });
    if (!hit) return 'missing';
    hit.devices = [...(hit.devices ?? []), id];
    return 'kept';
  }
  function connectChannels(p, { c, sprj, sp, sd }, id, carry) {
    const out = { kept: 0, missing: [] };
    const element = carry && sd.ets?.id ? elementOf(c.rawTree(sprj), sd.ets.id) : null;
    const own = new Set((element ? child(element, 'ChannelInstances')?.children ?? [] : []).map((x) => x.attrs.Id));
    walkFunctions(sp.buildings, (f) => {
      const mine = channelsOfFunction(f).filter((x) => x.device === sd.id);
      const raw = carry && f.ets?.id ? String(elementOf(c.rawTree(sprj), f.ets.id)?.attrs.Implements ?? '').split(/\s+/) : [];
      const nameless = raw.filter((x) => own.has(x) && !mine.some((m) => m.ets?.id === x));
      if (!mine.length && !nameless.length) return;
      let hit = null;
      walkFunctions(p.buildings, (t) => { if (!hit && sameElement('F', f.ets, t.ets)) hit = t; });
      if (!hit) { out.missing.push(f.name ?? ''); return; }
      if (mine.length) hit.channels = [...channelsOfFunction(hit), ...mine.map(({ ets: _e, ...x }) => ({ ...x, device: id }))];
      if (nameless.length) (carry.implements ??= []).push(...nameless.map((x) => ({ func: hit.id, instance: x.slice(sd.ets.id.length) })));
      out.kept += mine.length + nameless.length;
    });
    return out;
  }
  function ipFor(p, sd, original) {
    if (!sd.ipConfig) return { state: null, left: [] };
    const { ip, mac, ...rest } = structuredClone(sd.ipConfig);
    const taken = !!ip && p.devices.some((d) => d.ipConfig?.ip === ip);
    if (taken && rest.assign === 'Fixed') return { state: 'taken', left: [] };
    const left = [...(taken ? [{ path: 'IPConfig@IPAddress', reason: 'taken' }] : []), ...(mac && original ? [{ path: 'IPConfig@MACAddress', reason: 'original' }] : [])];
    return { state: 'kept', left, config: { ...rest, ...(ip && !taken && { ip }), ...(mac && !original && { mac }) } };
  }
  function carryFor(p, { c, sprj, sp, sd }, { links, same, ip }) {
    const source = sd.ets?.id ? elementOf(c.rawTree(sprj), sd.ets.id) : null;
    if (!source) return null;
    const theirs = gasOf(sp);
    const equal = matchLinks(Object.fromEntries(theirs.map((g) => [g.id, [g.id]])), theirs, gasOf(p)).links;
    return { source, schema: sp.etsSchema, gas: new Map(theirs.filter((g) => equal[g.id]).map((g) => [g.ets, equal[g.id][0]])), links, same, ip };
  }
  function placeTunnels(p, copy, sd, groups, passwords) {
    const old = tunnelsOf(sd);
    if (!old.length) return [];
    const line = deviceLine(copy);
    const same = deviceLine(sd) === line;
    const carried = !copy.address && tunnelNumbersMandatory(p.etsSchema);
    const free = (n) => { const a = `${line}.${n}`; return a !== copy.address && !isReservedAddress(a) && !addressOwner(p.devices, a); };
    const keeps = (x) => (same || carried) && Number.isInteger(x.address) && free(x.address);
    const slots = old.map((x, i) => {
      const { address, groups: _g, hasPassword: _p, ...rest } = structuredClone(x);
      return { ...(keeps(x) && { address }), ...rest, ...(passwords[x.bus] && { hasPassword: true }), ...(groups(i) && { groups: groups(i) }) };
    });
    const at = slots.flatMap((x, i) => (Number.isInteger(x.address) || Number.isInteger(old[i].address) || !sd.address ? [i] : []));
    const part = { address: copy.address, tunnels: at.map((i) => slots[i]) };
    assignTunnelAddresses(p.devices, part, p.etsSchema);
    at.forEach((i, k) => { slots[i] = part.tunnels[k]; });
    if (carried) {
      old.forEach((x, i) => {
        if (!Number.isInteger(x.address) || Number.isInteger(slots[i].address)) return;
        for (let n = TUNNEL_ADDRESS_MIN; n <= TUNNEL_ADDRESS_MAX; n++) {
          if (free(n) && !slots.some((s) => s.address === n)) { slots[i] = { ...slots[i], address: n }; break; }
        }
      });
    }
    copy.tunnels = slots;
    syncTunnelFields(copy);
    const full = (l, n) => (Number.isInteger(n) ? `${l}.${n}` : null);
    return old.map((x, index) => ({ index, name: x.name ?? '', from: full(deviceLine(sd), x.address), to: full(line, slots[index].address) })).filter((x) => x.from && x.from !== x.to);
  }

  function stageSecrets(prj, p, copy, secrets) {
    if (Object.keys(secrets.keys).length) xmlStageSecure(p, { deviceKeys: { [copy.id]: secrets.keys } });
    if (Object.keys(secrets.passwords).length) writePasswordOverrides(prj, copy, secrets.passwords, p);
    if (Object.keys(secrets.tunnels).length) xmlStageSecure(p, { tunnelPasswords: { [copy.id]: secrets.tunnels } });
    const cert = secrets.certificate;
    if (!cert || rawCertificateList(prj).some((x) => x.serialNumber === cert.serialNumber)) return;
    withCertificates(prj, p);
    p.deviceCertificates = [...(p.deviceCertificates ?? []).filter((x) => x.serialNumber !== cert.serialNumber), { serialNumber: cert.serialNumber }];
    if (p.removedCertificates) p.removedCertificates = p.removedCertificates.filter((x) => x !== cert.serialNumber);
    xmlStageSecure(p, { deviceCertificates: [cert] });
  }

  function originalPresent(prj, p, { c, sprj, sd }) {
    if (originalOf(sd, p.devices) || keysInUse(prj, c.deviceSecrets(sprj, sd))) return true;
    const el = sd.ets?.id ? elementOf(c.rawTree(sprj), sd.ets.id) : null;
    return !!el && elementsOf(rawTree(prj), 'DeviceInstance').some((x) => sameHardware(hardwareOf(el), hardwareOf(x)));
  }

  function previewDevice(prj, source, dev) {
    const from = sourceDevice(prj, source, dev);
    const p = readProjectShared(prj);
    const { total, possible, renamed, skipped } = linksFor(p, from);
    let productMissing = true, refusal = null;
    try { productMissing = missingProducts(prj, from).length > 0; } catch (e) {
      if (!['sourceProduct', 'productOtherVersion'].includes(e?.extra?.code)) throw e;
      refusal = e;
    }
    return { total, possible, renamed, skipped, productMissing, originalPresent: originalPresent(prj, p, from), blocked: refusal?.extra.code ?? null, message: refusal && { text: refusal.text, params: refusal.params }, lines: targetLines(p, from), zero: needsZero(from.c.isCouplerProduct(from.sprj, from.sd), from.sd) };
  }

  function restoreDevice(prj, source, dev, { address, line, links = true } = {}) {
    const from = sourceDevice(prj, source, dev);
    const { c, sprj, sp, sd } = from;
    const p = readProject(prj);
    const target = checkTarget(p, from, { address, line });
    const original = originalPresent(prj, p, from);
    const matched = links ? linksFor(p, from) : { links: {}, renamed: [], skipped: [] };
    const sending = links ? sendingFor(p, from, matched) : [];
    const { state, coms: all } = c.copySource(sprj, sd);
    const coms = knownComs(from, all);
    const secrets = c.deviceSecrets(sprj, sd);
    const kept = original ? null : secrets;

    const copy = deviceCopy(sd, { id: '', created: now(), coms });
    delete copy.created; copy.modified = now();
    if (target.address) copy.address = target.address; else copy.parkedOn = target.line;
    if (target.segment) copy.segment = target.segment;
    const space = sd.space ? spaceFor(p, sp, sd.space) : null;
    if (space) copy.space = space; else delete copy.space;
    for (const k of original ? FIELDS : ['serialNumber', ...FIELDS]) if (sd[k] !== undefined) copy[k] = structuredClone(sd[k]);
    const ip = ipFor(p, sd, original);
    if (ip.config) copy.ipConfig = ip.config;
    const flags = kept && passwordFlags(kept.passwords);
    if (flags) copy.ipSecurity = flags;
    const groups = (i) => matched.links[`${TUNNEL}${i}`];
    const own = Object.fromEntries(Object.entries(matched.links).filter(([k]) => !k.startsWith(TUNNEL)));
    if (Object.keys(own).length) copy.links = own;
    const tunnels = placeTunnels(p, copy, sd, groups, kept?.tunnels ?? {});

    const missing = missingProducts(prj, from);
    const staged = stageMissing(prj, from, missing);
    checkpoint(prj, 'restoreDevice');
    const before = snapshotRawFiles(prj);
    const carry = carryFor(p, from, { links, same: !original, ip: ip.state !== 'taken' });
    const undo = staged?.save(undefined, { undoable: true });
    const names = new Map(gasOf(p).map((g) => [g.id, { full: g.full, name: g.name }]));
    let trade, functions, keys, made;
    try {
      placeCopy(prj, p, copy, state, { index: p.devices.length, facts: (keys) => c.deviceModels(sprj, sp).facts(sd, keys) });
      trade = placeInTrade(p, from, copy.id);
      functions = connectChannels(p, from, copy.id, carry);
      if (kept) stageSecrets(prj, p, copy, kept);
      if (carry) xmlStageSecure(p, { deviceCarry: { [copy.id]: carry } });
      keys = autoGroupKeys(prj, p, new Set([...gasAffected(prj, p, copy), ...tunnelsOf(copy).flatMap((x) => x.groups ?? [])]));
      saveProject(p);
      made = readProjectShared(prj).devices.find((d) => d.id === copy.id);
      if (!made) throw new StoreError(500, N_('Das Gerät wurde beim Speichern nicht angelegt. Es wurde nichts geändert.'), { code: 'notSaved' });
    } catch (e) {
      try { rollbackRawFiles(prj, before); undo?.(); } catch (x) { console.warn(`Gerät zurückholen: Zurücknehmen unvollständig (${x?.code ?? x?.name}).`); }
      throw e;
    }
    try {
      if (staged) noteDerivedFrom(prj, new Map(missing.filter((x) => x.entry.derivedFrom).map((x) => [x.entry.id, x.entry.derivedFrom])));
      const view = copyView(state);
      if (view) writeView(prj, copy.id, view);
      if (copy.appId) { ctx.primeNewDeviceFacts?.(prj, copy); ctx.primeAfterAdd?.(prj, copy); }
    } catch { }
    const stateOf = (had, ok, no) => (had ? (ok ? 'kept' : no) : null);
    return {
      device: withoutImage(made),
      report: {
        renamed: matched.renamed, skipped: matched.skipped, sending,
        space: stateOf(sd.space, space, 'missing'), trade, functions, segment: stateOf(sd.segment, target.segment, deviceLine(sd) === target.line ? 'missing' : 'otherLine'),
        serial: stateOf(sd.serialNumber, !original, 'dropped'), secure: stateOf(secrets, kept, 'dropped'), ip: ip.state, tunnels,
        groupKeys: { added: keys.add.map((id) => names.get(id)), removed: keys.drop.map((id) => names.get(id)) },
        todos: todosFor(from), left: [...ip.left, ...(carry?.left ?? [])], productAdded: missing.length > 0,
      },
    };
  }

  return { previewDevice, restoreDevice };
}
