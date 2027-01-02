import { gaOf, gaSubtreeIds, walkGa } from '../../../../shared/core/group-addresses.js';
import { unlinkComs } from '../../../../shared/core/upgrade.js';
import { StoreError } from './base.js';
import { late } from './ctx.js';

export function createKeyPreview(ctx) {
  const { autoGroupKeys, findDevice, gasAffected, readProject } = late(ctx, 'autoGroupKeys', 'findDevice', 'gasAffected', 'readProject');
  const { duplicateDevice, importGroupAddresses, updateDevice } = late(ctx, 'duplicateDevice', 'importGroupAddresses', 'updateDevice');

  function groupKeyLosses(prj, { removeDevices, unlink, security, move, removeGas, update, duplicate, importOps } = {}) {
    if (update) return updateDevice(prj, update.device, update.patch, { dryRun: true }).keyedDrop;
    if (duplicate) return duplicateDevice(prj, duplicate.device, duplicate.options, { dryRun: true }).keyedDrop;
    if (importOps) return importOps.length ? importGroupAddresses(prj, { ops: importOps }, { dryRun: true }).keyedDrop : [];
    const p = readProject(prj);
    const keyed = (ids) => { const want = new Set(ids); const out = []; walkGa(p.groupAddresses, (n, level) => { if (level === 'ga' && n.keyed === true && want.has(n.id)) out.push(n.id); }); return out; };
    const nodeOf = (id) => { const f = gaOf(p.groupAddresses, id); if (!f) throw new StoreError(404, 'Gruppenadresse nicht gefunden.'); return f; };
    if (removeGas) return keyed(removeGas.flatMap((id) => gaSubtreeIds(nodeOf(id).node)));
    if (removeDevices) {
      const lost = new Set();
      for (const id of removeDevices) {
        const d = findDevice(p, id);
        const affected = gasAffected(prj, p, d);
        p.devices = p.devices.filter((x) => x !== d);
        for (const ga of autoGroupKeys(prj, p, affected).drop) lost.add(ga);
      }
      return [...lost];
    }
    if (unlink) {
      const d = findDevice(p, unlink.device);
      const gas = new Set(unlink.coms.flatMap((k) => d.links?.[k] ?? []));
      unlinkComs(d, unlink.coms);
      return autoGroupKeys(prj, p, gas).drop;
    }
    const { node, level } = nodeOf((security ?? move).ga);
    const ids = gaSubtreeIds(node);
    const before = keyed(ids);
    if (security) {
      node.security = security.value;
      if (level === 'ga' && security.value === 'off') return before;
    } else {
      const from = nodeOf(move.ga);
      const list = level === 'middle' ? from.main.middles : (from.middle ?? from.main).addresses;
      list.splice(list.indexOf(node), 1);
      nodeOf(move.parent).node[level === 'middle' ? 'middles' : 'addresses'].push(node);
    }
    return autoGroupKeys(prj, p, new Set(ids)).drop;
  }

  return { groupKeyLosses };
}
