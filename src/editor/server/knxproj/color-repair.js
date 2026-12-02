import { colorRepair, colorRepairCandidate } from '../../../shared/core/format.js';
import { resolveModelKey } from '../../../shared/core/id-zeros.js';
import { splitParameterRef } from '../../../shared/core/knxproj-read.js';

export const COLOR_CANDIDATE = /<ParameterInstanceRef\b[^>]*\bValue="(?:\s*-\d|#|[0-9A-Fa-f]{8}"|[0-9A-Fa-f]{6}")/;
export function repairColorText(text, modelFor) {
  if (!COLOR_CANDIDATE.test(text)) return { text, fixed: 0 };
  let fixed = 0;
  const out = text.replace(/<ParameterInstanceRef((?:\s+[\w:.-]+="[^"]*")*)(\s*\/?>)/g, (all, attrs, end) => {
    const v = /\bValue="([^"]*)"/.exec(attrs);
    const r = /\bRefId="([^"]*)"/.exec(attrs);
    if (!v || !r || !colorRepairCandidate(v[1])) return all;
    const fixedValue = colorRepair(v[1]);
    if (!fixedValue) return all;
    const sp = splitParameterRef(r[1]);
    const m = sp.appId ? modelFor(sp.appId) : null;
    if (!m) return all;
    const key = resolveModelKey(m.params, sp.ref) ?? resolveModelKey(m.params, sp.ref.replace(/_MI-\d+/g, ''));
    if (m.types?.[m.params[key]?.type]?.kind !== 'color') return all;
    fixed += 1;
    return `<ParameterInstanceRef${attrs.replace(v[0], `Value="${fixedValue}"`)}${end}`;
  });
  return { text: out, fixed };
}
