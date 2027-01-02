import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, fitPage } from '../../../shared/server/mcp/paging.js';
import { gaBitsOf, objectSizeBits } from '../../../shared/core/dpt-spec.js';
import { compareDeviceAddress } from '../../../shared/core/group-addresses.js';
import { FUNCTION_TYPES, addableFunctionTypes, roleName } from '../../../shared/core/functions.js';
import { gaEntries, dptOut, paParts } from './ids.js';
import { PROJECT_PROP, NOTE, enT } from './common.js';

export const CHECKS = Object.freeze({
  dpt_size_mismatch: 'warning', duplicate_address: 'warning', ga_no_sender: 'info', ga_unlinked: 'info', ga_without_dpt: 'info', device_without_address: 'info',
});
const CODES = Object.keys(CHECKS);
const OBJECTS_MAX = 10;

const sizeText = (bits) => (bits % 8 ? `${bits} bit` : bits === 8 ? '1 byte' : `${bits / 8} bytes`);

export function checkProject(project, { rows, busRefs }, bitsById = new Map()) {
  const findings = [];
  const devices = project.devices ?? [];
  const byId = new Map(devices.map((d) => [d.id, d]));
  const add = (code, target, text, extra) => findings.push({ code, severity: CHECKS[code], ...target, text, ...extra });
  const objectsOf = (list) => ({
    objects: list.slice(0, OBJECTS_MAX).map((r) => ({ address: byId.get(r.device)?.address || null, name: byId.get(r.device)?.name ?? '', com: r.number ?? null, size: r.size })),
    ...(list.length > OBJECTS_MAX && { objects_total: list.length }),
  });
  let unchecked = 0;

  for (const e of gaEntries(project.groupAddresses)) {
    const ga = { group_address: { address: e.text, name: e.name } };
    const links = rows.get(e.id) ?? [];
    const known = links.filter((r) => r.visible && r.flags);
    unchecked += links.length - known.length;
    if (!e.dpt) add('ga_without_dpt', ga, 'No datapoint type is set.');
    if (!links.length) {
      if (!busRefs.has(e.id)) add('ga_unlinked', ga, 'No group object is linked.');
      continue;
    }
    const sized = known.filter((r) => objectSizeBits(r.size) > 0);
    const own = e.dpt ? gaBitsOf(String(e.dpt).trim().split(/\s+/)[0], bitsById) : null;
    if (own > 0) {
      const odd = sized.filter((r) => objectSizeBits(r.size) !== own);
      if (odd.length) add('dpt_size_mismatch', ga, `The datapoint type ${dptOut(e.dpt)} has ${sizeText(own)}, but linked group objects have another size.`, objectsOf(odd));
    } else if (!e.dpt && new Set(sized.map((r) => objectSizeBits(r.size))).size > 1) {
      add('dpt_size_mismatch', ga, 'The linked group objects have different sizes.', objectsOf(sized));
    }
    if (known.length === links.length && !busRefs.has(e.id) && known.some((r) => r.flags.c && (r.flags.w || r.flags.u)) && !known.some((r) => r.send && r.flags.c && (r.flags.t || r.flags.r))) {
      add('ga_no_sender', ga, 'Group objects receive on this address, but no linked group object sends on it or answers read requests. The sender may be outside the project, e.g. a visualization.');
    }
  }

  const byAddress = new Map();
  for (const d of [...devices].sort((a, b) => compareDeviceAddress(a.address, b.address))) {
    const pa = paParts(d.address);
    if (!pa) { add('device_without_address', { device: { address: null, name: d.name ?? '', id: d.id } }, 'The device has no individual address.'); continue; }
    const key = pa.join('.');
    byAddress.set(key, [...(byAddress.get(key) ?? []), d]);
  }
  for (const [address, list] of byAddress) {
    if (list.length < 2) continue;
    add('duplicate_address', { device: { address, name: list[0].name ?? '', id: list[0].id } }, `${list.length} devices have the individual address ${address}.`,
      { devices: list.slice(0, OBJECTS_MAX).map((d) => ({ name: d.name ?? '', id: d.id })) });
  }
  findings.sort((a, b) => (a.severity === b.severity ? CODES.indexOf(a.code) - CODES.indexOf(b.code) : a.severity === 'warning' ? -1 : 1));
  return { findings, unchecked };
}

export const PRUEF_DEFS = [
  {
    name: 'editor_project_check',
    label: N_('Findet Auffälligkeiten wie fehlende Sender oder DPT.'),
    title: 'Check project',
    description: `Checks a project and lists findings with code, severity (warning or info), the object and a short text: ${CODES.map((c) => `${c} (${CHECKS[c]})`).join(', ')}. ga_no_sender is only a hint: the sender may be outside the project. Links whose group object cannot be read or is inactive are not judged (unchecked_links). summary counts all findings per code; code filters the list. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, code: { type: 'string', pattern: `^(${CODES.join('|')})$`, description: 'Only findings with this code.' }, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_function_type_list',
    label: N_('Listet Funktionstypen mit ihren Rollen auf.'),
    title: 'List function types',
    description: 'The function types of the ETS6 with their roles (role id, ETS role name, label, datapoint type). creatable: can be added to this project (ETS6 no longer offers deprecated types; older project schemas lack some types). Use the id as type in editor_function_create and a role id in its group addresses.',
    inputSchema: schema({ project: PROJECT_PROP }, ['project']),
  },
];

export function pruefTools(ctx) {
  const { projects, projectOf, projectRef, readProject } = ctx;

  const handlers = {
    editor_project_check(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      let dpts = [];
      try { dpts = projects.listDpts(row.id, { lang: 'en' }) ?? []; } catch { dpts = []; }
      const { findings, unchecked } = checkProject(p, projects.groupAddressLinkRows(row.id), new Map(dpts.filter((x) => Number.isFinite(x.bits)).map((x) => [x.id, x.bits])));
      const summary = Object.fromEntries(CODES.map((c) => [c, 0]));
      for (const f of findings) summary[f.code]++;
      const list = args.code === undefined ? findings : findings.filter((f) => f.code === args.code);
      return fitPage(list, args, (pg) => ({ project: projectRef(row), summary, unchecked_links: unchecked, findings: pg.items, total: pg.total, next_cursor: pg.next_cursor }));
    },

    editor_function_type_list(args) {
      const row = projectOf(args.project);
      const addable = new Set(addableFunctionTypes(readProject(row).etsSchema));
      return {
        project: projectRef(row),
        function_types: FUNCTION_TYPES.map((t) => ({
          id: t.id, name: enT(t.label), creatable: addable.has(t.id), ...(t.deprecated && { deprecated: true }),
          roles: t.points.map((pt) => ({ role: pt.role, role_name: roleName(pt.role), name: enT(pt.label), dpt: dptOut(pt.dpt), ...(pt.central && { central: true }), ...(pt.shared && { shared: true }) })),
        })),
      };
    },
  };
  return { handlers };
}
