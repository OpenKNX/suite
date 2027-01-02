import { dptParts } from '../../../shared/core/dpt.js';
import { gaBitsOf, objectSizeBits } from '../../../shared/core/dpt-spec.js';
import { ToolError, dptOut } from './ids.js';

export function dptId(text) {
  const m = /^(\d+)\.(\d+|\*)$/.exec(text);
  if (!m) return text;
  return m[2] === '*' ? `DPT-${Number(m[1])}` : `DPST-${Number(m[1])}-${Number(m[2])}`;
}

const sizeText = (bits) => (bits === null ? 'variable or unknown size' : bits % 8 ? `${bits} bit` : bits === 8 ? '1 byte' : `${bits / 8} bytes`);

function linkedBits(projects, prj, project, gaId) {
  const sizes = new Set();
  for (const d of project.devices ?? []) {
    const keys = Object.entries(d.links ?? {}).filter(([, l]) => l.includes(gaId)).map(([k]) => k);
    if (!keys.length) continue;
    const coms = projects.deviceComList(prj, d.id)?.coms ?? [];
    for (const c of coms) if (keys.includes(c.com)) { const bits = objectSizeBits(c.size); if (bits) sizes.add(bits); }
  }
  return [...sizes];
}

export function dptFit({ projects, prj, project, entry, given, dpts }) {
  const known = entry?.dpt ? String(entry.dpt).trim().split(/\s+/)[0] : null;
  if (!given || !entry) return { known, checked: false };
  const bitsById = new Map(dpts.filter((x) => Number.isFinite(x.bits)).map((x) => [x.id, x.bits]));
  const own = gaBitsOf(dptId(given), bitsById);
  if (known) {
    const bits = gaBitsOf(known, bitsById);
    const fits = own !== null && bits !== null ? own === bits : dptParts(dptId(given))?.[0] === dptParts(known)?.[0];
    if (!fits) throw new ToolError(`Datapoint type ${dptOut(dptId(given))} (${sizeText(own)}) does not fit: group address ${entry.text} has ${dptOut(known)} (${sizeText(bits)}) in the project; nothing was sent or changed.`);
    return { known, checked: true };
  }
  const sizes = own === null ? [] : linkedBits(projects, prj, project, entry.id);
  if (!sizes.length) return { known, checked: false };
  if (!sizes.includes(own)) throw new ToolError(`Datapoint type ${dptOut(dptId(given))} (${sizeText(own)}) does not fit: the group objects linked to ${entry.text} have ${sizes.map(sizeText).join(', ')}; nothing was sent or changed.`);
  return { known, checked: true };
}
