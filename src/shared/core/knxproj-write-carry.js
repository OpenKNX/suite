import { splitComObjectRef, splitParameterRef } from './knxproj-read.js';
import { setComLinks } from './knxproj-write-links.js';
import { setOrdered } from './knxproj-write-maps.js';
import { orderComAttrs } from './com-settings.js';
import { resolveModelKey, unpadIds } from './id-zeros.js';
import { el } from './xml-write.js';
import { child, kids } from './xml.js';

const set = (...names) => new Set(names);
const DEVICE_SKIP = set('Id', 'Puid', 'Address', 'ProductRefId', 'Hardware2ProgramRefId', 'SerialNumber', 'LastModified',
  'ApplicationProgramLoaded', 'CommunicationPartLoaded', 'IndividualAddressLoaded', 'MediumConfigLoaded', 'ParametersLoaded', 'LastDownload', 'DownloadCounter', 'CheckSums', 'LoadedImage',
  'IsActivityCalculated', 'IsCommunicationObjectVisibilityCalculated');
const DEVICE_SAME = set('UniqueId', 'ReadMaxAPDULength', 'ReadMaxRoutingAPDULength', 'LastUsedAPDULength');
const SECRET = set('Password', 'PasswordHash');
const NONE = set();
const FREE_TEXT = set('Name', 'Description', 'Comment', 'InstallationHints', 'Text', 'FunctionText', 'CustomizedText', 'Value');
const RTF = set('Comment', 'InstallationHints');
const BARE_COM = set('Id', 'Puid', 'RefId', 'ChannelId', 'Links');
const FULL_REF = /P-[0-9A-Fa-f]{4}-\d+_[A-Za-z]+-\d+/;
const REL_REF = /(?:^|[\s/])(?:DI|GA|GR|GF|BP|A|L|S|T|F)-\d+(?=$|[\s/_])/;
const DEVICE_ID = /^(P-[0-9A-Fa-f]{4}-\d+_)?(DI-\d+)$/;

export function carryDevice(ctx, dEl, { source, schema, gas, links = true, same = false, ip = true, app = true, appId, model }) {
  const { caps, byId, puid12, insertChild, ensureChild, detach, gaElId } = ctx;
  const left = new Map();
  const drop = (path, reason) => { left.set(`${path}|${reason}`, { path, reason }); };
  if (schema > caps.schema) { drop('DeviceInstance', 'schema'); return [...left.values()]; }

  const [, prefix = '', own] = DEVICE_ID.exec(source.attrs.Id) ?? [];
  const mine = own && new RegExp(`(^|[^A-Za-z0-9_-])(${prefix})?${own}(?!\\d)`, 'g');
  function valueOf(name, value) {
    if (FREE_TEXT.has(name)) return value;
    const rest = mine ? value.replace(mine, '$1') : value;
    if (FULL_REF.test(rest) || REL_REF.test(rest)) return null;
    return mine ? value.replace(mine, (_m, before, full) => `${before}${full ? dEl.attrs.Id : ctx.rel(dEl.attrs.Id)}`) : value;
  }
  function enrich(to, from, path, skip = NONE) {
    for (const [name, value] of Object.entries(from.attrs)) {
      if (skip.has(name) || (to.attrs[name] !== undefined && !RTF.has(name))) continue;
      const v = valueOf(name, value);
      if (v === null) drop(`${path}@${name}`, 'reference');
      else if (v === '') to.attrs[name] = '';
      else setOrdered(to, name, v);
    }
  }
  function partOf(from, path, skip = NONE) {
    if (from.attrs.Id !== undefined && valueOf('Id', from.attrs.Id) === null) { drop(path, 'reference'); return null; }
    const to = el(from.name);
    enrich(to, from, path, skip);
    addChildren(to, from, path);
    return to;
  }
  function copyOf(from, path) {
    const attrs = {};
    for (const [name, value] of Object.entries(from.attrs)) {
      attrs[name] = valueOf(name, value);
      if (attrs[name] === null) { drop(path, 'reference'); return null; }
    }
    const textOf = (s) => (from.name === 'Data' ? s : valueOf(from.name, s));
    const text = from.text === undefined ? undefined : textOf(from.text);
    const texts = from.texts?.map((x) => ({ ...x, text: textOf(x.text) }));
    if (text === null || texts?.some((x) => x.text === null)) { drop(path, 'reference'); return null; }
    const children = from.children.map((c) => copyOf(c, `${path}/${c.name}`));
    if (children.includes(null)) return null;
    return { ...el(from.name, attrs, children), ...(text !== undefined && { text }), ...(texts && { texts }) };
  }
  function addChildren(to, from, path, skip = NONE) {
    const has = new Set(to.children.map((c) => c.name));
    for (const c of from.children) {
      if (skip.has(c.name) || has.has(c.name)) continue;
      const copy = copyOf(c, `${path}/${c.name}`);
      if (copy) insertChild(to, copy);
    }
  }
  function groupIds(ids, path) {
    const known = links ? ids.map((id) => gaElId.get(gas.get(id.startsWith('P-') ? id : `${prefix}${id}`))).filter(Boolean) : [];
    if (links && known.length < ids.length) drop(path, 'groupAddress');
    return known;
  }
  const tokens = (s) => String(s ?? '').split(/\s+/).filter(Boolean);
  const listOf = (name) => kids(child(source, name) ?? { children: [] }, name.slice(0, -1));
  const refKey = (id) => unpadIds(String(id ?? '').replace(/^M-[^_]+_A-[^_]+_/, ''));

  const knowsParam = (ref) => !model?.params || resolveModelKey(model.params, splitParameterRef(ref).ref) !== undefined;
  let oids = null;
  function knowsCom(refId) {
    if (!model?.coms) return true;
    const { ref, comKey } = splitComObjectRef(refId);
    if (resolveModelKey(model.coms, `${appId}_${ref}`)) return true;
    oids ??= new Set(Object.values(model.coms).map((c) => unpadIds(c.oid)));
    return oids.has(unpadIds(`${appId}_${comKey}`));
  }

  function parameters() {
    const at = (box) => new Map(kids(box ?? { children: [] }, 'ParameterInstanceRef').map((e) => [refKey(e.attrs.RefId), e]));
    const here = at(child(dEl, 'ParameterInstanceRefs'));
    for (const from of listOf('ParameterInstanceRefs')) {
      const { Id: _i, RefId, Value, Puid: _p, ...more } = from.attrs;
      let to = here.get(refKey(RefId));
      if (!to && !knowsParam(RefId)) { drop('ParameterInstanceRef', 'unknown'); continue; }
      if (!to && !Object.keys(more).length && !from.children.length && app) continue;
      if (!to) to = insertChild(ensureChild(dEl, 'ParameterInstanceRefs'), el('ParameterInstanceRef', puid12({ RefId, Value })));
      enrich(to, from, 'ParameterInstanceRef', set('Id', 'Puid', 'Value'));
      addChildren(to, from, 'ParameterInstanceRef');
    }
  }
  const linkTokens = (e) => [...tokens(e.attrs.Links), ...(child(e, 'Connectors')?.children ?? []).map((c) => c.attrs.GroupAddressRefId).filter(Boolean)];
  function comObjects() {
    const key = (e) => unpadIds(splitComObjectRef(e.attrs.RefId).ref);
    const here = new Map(kids(child(dEl, 'ComObjectInstanceRefs') ?? { children: [] }, 'ComObjectInstanceRef').reverse().map((e) => [key(e), e]));
    const skip = set('Id', 'Puid', 'Links', 'Acknowledges');
    const linkKids = set('Connectors');
    for (const from of listOf('ComObjectInstanceRefs')) {
      let to = here.get(key(from));
      if (!to && !knowsCom(from.attrs.RefId)) {
        if (links && linkTokens(from).length) drop('ComObjectInstanceRef@Links', 'unknown');
        if (from.children.some((c) => !linkKids.has(c.name)) || Object.keys(from.attrs).some((k) => !BARE_COM.has(k))) drop('ComObjectInstanceRef', 'unknown');
        continue;
      }
      const fresh = !to;
      if (fresh) to = el('ComObjectInstanceRef', puid12({ RefId: from.attrs.RefId }));
      enrich(to, from, 'ComObjectInstanceRef', skip);
      addChildren(to, from, 'ComObjectInstanceRef', linkKids);
      const { ChannelId } = to.attrs;
      if (ChannelId?.includes('_CI-') && !byId.has(ctx.full(ChannelId))) { delete to.attrs.ChannelId; drop('ComObjectInstanceRef@ChannelId', 'reference'); }
      const acks = groupIds(tokens(from.attrs.Acknowledges), 'ComObjectInstanceRef@Acknowledges');
      if (acks.length) setOrdered(to, 'Acknowledges', acks.map(ctx.rel).join(' '));
      if (!app) setComLinks(ctx, to, groupIds(linkTokens(from), 'ComObjectInstanceRef@Links'));
      to.attrs = orderComAttrs(to.attrs);
      if (fresh && (to.children.length || Object.keys(to.attrs).some((k) => k !== 'RefId' && k !== 'ChannelId' && k !== 'Puid'))) {
        insertChild(ensureChild(dEl, 'ComObjectInstanceRefs'), to);
        here.set(key(from), to);
      }
    }
  }
  function channels() {
    const box = child(source, 'ChannelInstances');
    if (!box || child(dEl, 'ChannelInstances')) return;
    const list = kids(box, 'ChannelInstance').map((c) => partOf(c, 'ChannelInstance')).filter(Boolean);
    if (!list.length) return;
    insertChild(dEl, el('ChannelInstances', {}, list));
    for (const c of list) if (c.attrs.Id) byId.set(c.attrs.Id, c);
  }
  function modules() {
    const here = new Map(kids(child(dEl, 'ModuleInstances') ?? { children: [] }, 'ModuleInstance').map((e) => [unpadIds(e.attrs.Id), e]));
    for (const from of listOf('ModuleInstances')) {
      const to = here.get(unpadIds(from.attrs.Id));
      if (!to) { if (model) drop('ModuleInstance', 'unknown'); continue; }
      enrich(to, from, 'ModuleInstance');
      addChildren(to, from, 'ModuleInstance', set('Arguments'));
    }
  }
  function addresses() {
    const from = kids(child(source, 'AdditionalAddresses') ?? { children: [] }, 'Address');
    const to = kids(child(dEl, 'AdditionalAddresses') ?? { children: [] }, 'Address');
    if (from.length === to.length) from.forEach((e, i) => { enrich(to[i], e, 'Address', set('Address')); addChildren(to[i], e, 'Address'); });
    else if (from.some((e) => Object.keys(e.attrs).some((k) => k !== 'Address'))) drop('AdditionalAddresses/Address', 'slots');
  }
  function binaries() {
    for (const box of kids(source, 'BinaryData')) {
      const list = [];
      for (const from of kids(box, 'BinaryData')) {
        if (!same && from.attrs.DoNotCopy === 'true') { drop('BinaryData', 'doNotCopy'); continue; }
        if (!child(from, 'Data')?.text) { drop('BinaryData', 'file'); continue; }
        const copy = partOf(from, 'BinaryData', set('Puid'));
        if (!copy) continue;
        const { AutoCopy, ...attrs } = copy.attrs;
        copy.attrs = puid12({ ...attrs, ...(AutoCopy && (caps.ets5 ? { AutoCopy } : { DoNotCopy: AutoCopy })) });
        list.push(copy);
      }
      if (list.length) insertChild(dEl, el('BinaryData', {}, list));
    }
  }
  function single(name, wanted, skip) {
    const from = child(source, name);
    if (!from || !wanted) return;
    const to = child(dEl, name) ?? insertChild(dEl, el(name));
    enrich(to, from, name, skip);
    addChildren(to, from, name);
    if (!Object.keys(to.attrs).length && !to.children.length) detach(to);
  }
  function busInterfaces() {
    const here = new Map(kids(child(dEl, 'BusInterfaces') ?? { children: [] }, 'BusInterface').map((e) => [e.attrs.RefId, e]));
    for (const from of listOf('BusInterfaces')) {
      const known = here.get(from.attrs.RefId);
      const to = known ?? el('BusInterface');
      enrich(to, from, 'BusInterface', same ? NONE : SECRET);
      addChildren(to, from, 'BusInterface', set('Connectors'));
      if (known) continue;
      const ids = groupIds(linkTokens(from), 'BusInterface/Connectors');
      if (ids.length) insertChild(to, el('Connectors', {}, ids.map((GroupAddressRefId) => el('Connector', { GroupAddressRefId }))));
      if (to.children.length || Object.keys(to.attrs).some((k) => k !== 'RefId')) insertChild(ensureChild(dEl, 'BusInterfaces'), to);
    }
  }

  for (const name of same ? [] : DEVICE_SAME) if (source.attrs[name] !== undefined) drop(`DeviceInstance@${name}`, 'original');
  enrich(dEl, source, 'DeviceInstance', same ? DEVICE_SKIP : new Set([...DEVICE_SKIP, ...DEVICE_SAME]));
  parameters();
  channels();
  comObjects();
  modules();
  addresses();
  binaries();
  single('IPConfig', ip, same ? set('IPAddress') : set('IPAddress', 'MACAddress'));
  single('Security', same && caps.secure, NONE);
  if (caps.busInterfaces) busInterfaces();
  addChildren(dEl, source, 'DeviceInstance', set('ParameterInstanceRefs', 'ComObjectInstanceRefs', 'ChannelInstances', 'ModuleInstances', 'GroupObjectTree', 'AdditionalAddresses', 'BinaryData', 'IPConfig',
    'Security', 'BusInterfaces', 'RfFastAckSlots'));
  return [...left.values()];
}
