import { t } from './i18n.js';
import { BUS_ACCESS_MIN_SCHEMA, busAccessKey, busAccessLabel, busAccessSchemaOk, busAccessWritable } from '../core/bus-access.js';
import { redrawPropsAfterSave } from './deferred-redraw.js';
import { followTopic } from './live-topics.js';

const BUS_AUTO = 'auto';
const BUS_SAVED = '__saved';
const POLL_MS = 5000;

const REASON = {
  routing: () => t('Routing kann nicht als feste Verbindung des Backbones gespeichert werden.'),
  port: () => t('Nur Tunnel mit Port 3671 können als feste Verbindung gespeichert werden.'),
  serial: () => t('Die Suche liefert für diesen Tunnel keine Seriennummer und MAC-Adresse – ohne sie lässt sich die Verbindung nicht wie in der ETS6 speichern.'),
  secure: () => t('Gesicherte Tunnel (KNX IP Secure) können nicht als feste Verbindung des Backbones gespeichert werden.'),
  name: () => t('Der Name dieses Tunnels ist als feste Verbindung nicht geeignet.'),
};

export function createBackboneConnection({ ctx, RO = false } = {}) {
  const live = { list: null, at: 0, busy: false, mod: null };
  let shownProject = null;
  const diagnostics = () => (RO || !ctx.config?.modules?.backboneConnection ? null : ctx.config?.api?.diagnostics ?? null);
  const choiceOf = (key) => live.list?.find((c) => c.key === key);

  function choices(project) {
    const saved = project?.backboneBusAccess ?? null;
    const savedKey = busAccessKey(saved);
    const options = [{ value: BUS_AUTO, label: t('Automatisch') }];
    const seen = new Set();
    for (const o of live.list ?? []) {
      if (seen.has(o.key)) continue;
      seen.add(o.key);
      if (o.routing) { options.push({ value: o.key, label: o.label, disabled: true, title: REASON.routing() }); continue; }
      if (o.unreachable) continue;
      const w = busAccessWritable({ ip: o.ip, port: o.port, serial: o.serial, mac: o.mac, name: o.name, secure: o.secure });
      options.push(w.ok ? { value: o.key, label: o.label } : { value: o.key, label: o.label, disabled: true, title: REASON[w.reason]() });
    }
    let value = BUS_AUTO;
    if (saved) {
      const name = busAccessLabel(saved);
      if (savedKey) {
        value = savedKey;
        if (!options.some((o) => o.value === savedKey)) options.push({ value: savedKey, label: live.list ? t('{name} (nicht verfügbar)', { name }) : name });
      } else {
        value = BUS_SAVED;
        options.push({ value: BUS_SAVED, label: name, hidden: true });
      }
    }
    return { value, options };
  }

  function refresh(project) {
    const api = diagnostics();
    if (!api?.state) return;
    shownProject = project;
    if (ctx.liveTopics) { follow(api); return; }
    if (live.busy || Date.now() - live.at < POLL_MS) return;
    live.busy = true;
    load(() => api.state()).finally(() => { live.busy = false; live.at = Date.now(); });
  }
  async function load(ask) {
    const sig = () => JSON.stringify(choices(shownProject));
    const before = sig();
    try {
      const answer = ask();
      const [s, mod] = await Promise.all([answer, live.mod ?? ctx.config.modules.backboneConnection()]);
      live.mod = mod;
      if (s?.result && Array.isArray(s.result.devices)) live.list = mod.liveChoices(s.result, s.multicast);
    } catch { }
    if (sig() !== before) redrawPropsAfterSave(ctx);
  }
  let follower = null;
  let drawing = false;
  const fieldShown = () => [...document.querySelectorAll('[data-key="busAccess"]')].some((e) => !e.closest('[hidden]'));
  function follow(api) {
    if (follower) return;
    drawing = true;
    follower = followTopic(ctx.liveTopics, () => {
      if (drawing || fieldShown()) return { topic: 'connections', key: 'state:' };
      follower?.stop();
      follower = null;
      return null;
    }, (get) => load(() => get(() => api.state())), { fallbackMs: POLL_MS });
    follower.start();
    queueMicrotask(() => { drawing = false; });
  }

  function schemaLock(project) {
    if (RO || project?.etsSchema === undefined || project?.etsSchema === null || busAccessSchemaOk(project.etsSchema)) return { disabled: false, title: '' };
    return { disabled: true, title: t('Die feste Verbindung des Backbones gibt es erst ab Schema {schema}. Projekt mit „Schema anheben …“ anheben, um sie zu setzen.', { schema: BUS_ACCESS_MIN_SCHEMA }) };
  }

  return {
    field(d) {
      refresh(d.project);
      const { value, options } = choices(d.project);
      const lock = schemaLock(d.project);
      return { key: 'busAccess', label: t('Verbindung'), kind: 'select', value, options, readonly: RO, disabled: lock.disabled,
        title: lock.disabled ? lock.title : t('Unter „Automatisch“ nehmen Aufträge dieses Projekts zuerst diese Verbindung, solange sie erreichbar ist.') };
    },
    payload(value) {
      if (value === BUS_AUTO) return null;
      const o = choiceOf(value);
      if (!o || o.routing || o.unreachable || !busAccessWritable({ ip: o.ip, port: o.port, serial: o.serial, mac: o.mac, name: o.name, secure: o.secure }).ok) return undefined;
      return { ip: o.ip, port: o.port, serial: o.serial, mac: o.mac, name: o.name };
    },
  };
}
