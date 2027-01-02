import crypto from 'node:crypto';
import { sameAppSeries } from '../../../shared/core/meta.js';
import { etsClassOf } from '../../../shared/core/schema-caps.js';
import { etsVersion } from '../../../shared/core/format.js';
import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { ToolError, resolveDevice } from './ids.js';
import { enT, PROJECT_PROP, NOTE } from './common.js';
import { tokenOf } from './lease.js';
import { mutationKit, writeTool, keysLost, KEYS_NOTE } from './tools-aufbau-kit.js';
import { createProductFinder, intoProject, PRODUCT_PROPS } from './products.js';

const LIST_MAX = 50;
const CHECKS_MAX = 50;

const SERIES_NOTE = 'This product does not fit: a device can only be changed to another version of its own application program (same manufacturer and application number). For another application program, add a new device.';
const AGAIN = 'Run editor_application_check again and use its new check_id.';
const STALE_NOTE = `Nothing was changed: this check_id is unknown, expired, already used or not yours, or the device or project has changed since the check. ${AGAIN}`;
const DIFFERS_NOTE = `Nothing was changed on the device: after copying the product into the project catalog the result differs from the check. ${AGAIN}`;
const IMPOSSIBLE_NOTE = 'Values cannot be taken over to this version; use mode "reset" (defaults, all links removed). Nothing was changed.';
const PREVIOUS_NOTE = 'This is a previous version of the current one: a downgrade is generally not intended.';
const RISKY_NOTE = 'Taking over the values is not intended here. Things not listed may also not be taken over; check the application afterwards.';
const UNKNOWN_NOTE = 'The current application program of this device is unknown (no application or product data missing); it cannot be changed.';

const DEVICE = { type: 'string', minLength: 1, maxLength: 200, description: 'Individual address ("1.1.5") or device name.' };

export const APPLICATION_READ_DEFS = [
  {
    name: 'editor_application_list',
    label: N_('Listet die möglichen Versionen der Applikation eines Geräts auf.'),
    title: 'Versions of an application program',
    description: `The current application program of a device and the versions it can be changed to (same manufacturer and application number), from the project catalog and the global catalog (source). Check one with editor_application_check. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, device: DEVICE }, ['project', 'device']),
  },
  {
    name: 'editor_application_check',
    label: N_('Prüft, was beim Wechsel der Applikation übernommen wird und was wegfällt.'),
    title: 'Check a change of the application program',
    description: `Checks changing the application program of a device to another version, given by product_id or order_number (and application, see editor_application_list). Changes nothing. Returns the compatibility, the possible modes ("migrate" takes the values over, "reset" starts with the defaults and removes all links) with the recommended one, per mode what would be lost (settings, group objects, links; cut to ${LIST_MAX} entries with totals) and a check_id for editor_application_update. Show the losses to the user before applying. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, device: DEVICE, ...PRODUCT_PROPS }, ['project', 'device']),
  },
];

export const APPLICATION_DEFS = [
  writeTool({
    name: 'editor_application_update',
    label: N_('Wechselt die Applikation eines Geräts nach einer Vorabprüfung.'),
    title: 'Change the application program',
    description: 'Applies a change checked with editor_application_check: check_id and mode ("migrate" or "reset"). The check is the confirmation, so only apply what the user agreed to. If the device or project changed since the check, nothing is changed and a new check is needed. A product from the global catalog is copied into the project catalog first.',
    properties: { check_id: { type: 'string', minLength: 1, maxLength: 64, description: 'check_id from editor_application_check.' }, mode: { type: 'string', pattern: '^(migrate|reset)$', description: 'migrate or reset.' } },
    required: ['check_id', 'mode'],
  }),
];

export function versionChoices(entry, app, local, global) {
  const found = new Map();
  const add = (e, source) => {
    for (const a of e.apps ?? []) {
      if (found.has(a.id) || !sameAppSeries(entry, app, e, a)) continue;
      if (source === 'global' && [...found.values()].some((c) => c.source === 'global' && c.version_number === Number(a.version) && etsClassOf(c.schema) !== etsClassOf(e.schema))) continue;
      found.set(a.id, { application: a.id, product_id: e.id, name: a.name ?? '', version: etsVersion(a.version), version_number: Number(a.version), source, schema: e.schema });
    }
  };
  add(entry, 'project');
  for (const e of local) add(e, 'project');
  for (const e of global) add(e, 'global');
  return [...found.values()].sort((x, y) => x.version_number - y.version_number || x.name.localeCompare(y.name));
}

export function applicationTools(ctx, { lease, catalog = null, now = () => Date.now() } = {}) {
  const { projects, projectOf, projectRef, guarded } = ctx;
  const { change } = mutationKit(ctx, { lease });
  const find = createProductFinder({ projects, catalog });
  const checks = new Map();
  const out = (d) => ({ address: d.address || null, name: d.name ?? '', id: d.id });
  const caller = () => tokenOf()?.id ?? null;

  function current(prj, devices, value) {
    const d = resolveDevice(devices, value);
    const entry = projects.listCatalog(prj).find((e) => e.id === d.pid);
    const app = entry?.apps?.find((a) => a.id === d.appId);
    if (!app) throw new ToolError(UNKNOWN_NOTE);
    return { d, entry, app };
  }

  const check = (prj, id, target) => {
    const cs = ctx.settingCharset?.();
    return guarded(() => projects.checkApplication(prj, id, { ...target, ...(cs && { charset: cs }) }, { t: enT, lang: undefined }));
  };

  function evaluate(prj, id, r, tree) {
    const ways = {};
    for (const mode of ['migrate', 'reset']) {
      if (!r.variants[mode]) continue;
      const losses = guarded(() => projects.changeLosses(prj, id, { ticket: r.ticket, variant: mode }));
      ways[mode] = { sig: JSON.stringify({ compat: r.compat, ways: r.ways, variant: r.variants[mode], losses }), result: consequences(r, mode, losses, tree) };
    }
    return ways;
  }

  function takeBack(prj, had) {
    try {
      for (const e of projects.listCatalog(prj)) if (!had.has(e.id)) projects.removeFromCatalog(prj, e.id);
    } catch (e) { console.warn(`MCP: übernommenes Produkt blieb im Projektkatalog (${e?.message ?? e}).`); }
  }

  const handlers = {
    editor_application_list(args) {
      const row = projectOf(args.project);
      const { d, entry, app } = current(row.id, projects.readProjectShared(row.id).devices ?? [], args.device);
      const all = versionChoices(entry, app, projects.listCatalog(row.id), catalog?.listProducts() ?? []);
      const strip = ({ version_number: _n, schema: _s, ...v }) => ({ ...v, ...(v.application === d.appId && { current: true }) });
      return { project: projectRef(row), device: out(d), current: { application: app.id, product_id: entry.id, name: app.name ?? '', version: etsVersion(app.version) }, versions: all.slice(0, LIST_MAX).map(strip), total: all.length };
    },

    async editor_application_check(args) {
      const row = projectOf(args.project);
      const read = projects.readProjectShared(row.id);
      const { d, entry, app } = current(row.id, read.devices ?? [], args.device);
      const hit = find(row.id, args, Object.assign((e, a) => sameAppSeries(entry, app, e, a), { reason: SERIES_NOTE }));
      if (hit.appId === d.appId) throw new ToolError('The device already uses this application program.');
      const state = projects.stateId(row.id);
      const r = await check(row.id, d.id, { pid: hit.entry.id, appId: hit.appId, global: hit.source === 'global' });
      const ways = evaluate(row.id, d.id, r, read.groupAddresses);
      for (const [id, c] of checks) if (c.until <= now()) checks.delete(id);
      while (checks.size >= CHECKS_MAX) checks.delete(checks.keys().next().value);
      const checkId = crypto.randomBytes(18).toString('base64url');
      const until = Date.parse(r.expiresAt);
      checks.set(checkId, { tokenId: caller(), prj: row.id, device: d.id, ticket: r.ticket, hit, state, sigs: Object.fromEntries(Object.entries(ways).map(([m, w]) => [m, w.sig])), until: Number.isNaN(until) ? now() : until });
      return {
        project: projectRef(row), device: out(d), check_id: checkId, expires_at: r.expiresAt, compatibility: r.compat,
        from: { application: r.from.appId, version: etsVersion(r.from.version) }, to: { application: r.to.appId, version: etsVersion(r.to.version), source: hit.source },
        modes: Object.keys(ways), recommended: r.ways.preselect,
        ...Object.fromEntries(Object.entries(ways).map(([m, w]) => [m, w.result])),
        note: 'Nothing was changed.',
      };
    },

    editor_application_update(args) {
      return change(args, { key: N_('Applikation gewechselt'), params: {} }, async ({ prj, read }) => {
        const c = checks.get(args.check_id);
        if (!c || c.tokenId !== caller() || c.prj !== prj || c.until <= now()) throw new ToolError(STALE_NOTE);
        if (projects.stateId(prj) !== c.state) { checks.delete(args.check_id); throw new ToolError(STALE_NOTE); }
        const { mode } = args;
        if (!c.sigs[mode]) throw new ToolError(IMPOSSIBLE_NOTE);
        checks.delete(args.check_id);
        let { ticket } = c;
        const had = new Set(projects.listCatalog(prj).map((e) => e.id));
        let done;
        try {
          if (c.hit.source === 'global') {
            const taken = intoProject(ctx, prj, c.hit);
            const r = await check(prj, c.device, { pid: taken.entry.id, appId: taken.appId });
            if (evaluate(prj, c.device, r, read().groupAddresses)[mode]?.sig !== c.sigs[mode]) throw new ToolError(DIFFERS_NOTE);
            ticket = r.ticket;
          }
          done = guarded(() => {
            try { return projects.changeWithTicket(prj, c.device, { ticket, variant: mode }, { t: enT }); } catch (e) {
              if (e?.extra?.code === 'changeStale') throw new ToolError(STALE_NOTE);
              throw e;
            }
          });
        } catch (e) {
          takeBack(prj, had);
          throw e;
        }
        const fresh = read().devices.find((x) => x.id === c.device);
        return { changed: true, mode, device: out(fresh), application: fresh.appId ?? null, values_taken_over: done.mapped, group_object_links_removed: done.unlinked?.length ?? 0 };
      });
    },
  };
  return { handlers, sources: {} };
}

function consequences(r, mode, losses, tree) {
  const v = r.variants[mode];
  const cut = (list, fn) => (list ?? []).slice(0, LIST_MAX).map(fn);
  const coms = v.coms ?? [];
  const settings = v.comSettings ?? [];
  const t = losses.tunnels;
  const keys = keysLost(tree, losses.groupKeys);
  const warnings = [...(r.compat === 'revert' ? [PREVIOUS_NOTE] : []), ...(mode === 'migrate' && r.ways.migrate === 'risky' ? [RISKY_NOTE] : [])];
  const value = (x) => ({ parameter: x.text, value: x.display ?? x.value, reason: x.reason });
  return {
    ...(mode === 'migrate' && { values_taken_over: v.mapped, values_dropped: cut(v.dropped, value), values_dropped_total: v.dropped.length, values_with_warning: cut(v.warnings, value), values_with_warning_total: v.warnings.length }),
    group_objects_removed: cut(coms, (c) => ({ number: c.number, name: c.text, links_removed: c.links })), group_objects_removed_total: coms.length,
    ...(mode === 'reset' && { all_links_removed: v.links }),
    ...(settings.length && { group_object_settings_lost: cut(settings, (c) => ({ number: c.number, name: c.text })), group_object_settings_lost_total: settings.length }),
    ...(t && Object.values(t).some(Boolean) && { tunnels_lost: { tunnels: t.tunnels, passwords: t.passwords, names_and_texts: t.texts, group_address_links: t.groups } }),
    ...keys, ...(keys.group_keys_lost && { notes: [KEYS_NOTE] }), ...(warnings.length && { warnings }),
  };
}
