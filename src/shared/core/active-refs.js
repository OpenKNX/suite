import { expand, evalMemo, requireDeviceModel } from './logic.js';

export function activeParamRefs(model, values, nodes = model.dynamic, out = new Set(), memo = evalMemo()) {
  if (nodes === model.dynamic) requireDeviceModel(model);
  for (const n of expand(nodes ?? [], values, [], memo)) {
    if (n.t === 'p' && n.ref) out.add(n.ref);
    if (n.t === 'as') { if (n.target) out.add(n.target); if (n.source) out.add(n.source); }
    if (n.pref) out.add(n.pref);
    if (n.children) activeParamRefs(model, values, n.children, out, memo);
  }
  return out;
}
