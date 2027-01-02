export function nextTreeSelection(cur, id, { ctrl = false, shift = false } = {}, rowIds = [], { lead = false } = {}) {
  const ids = cur.ids ?? [];
  const base = cur.base ?? [];
  const anchor = cur.anchor ?? ids[0];
  if (shift && anchor != null && ids.length) {
    const a = rowIds.indexOf(anchor);
    const b = rowIds.indexOf(id);
    if (a < 0 || b < 0) return { ids: [id], anchor: id, base: [], active: id };
    const have = new Set(base);
    const range = rowIds.slice(Math.min(a, b), Math.max(a, b) + 1).filter((x) => !have.has(x));
    let out = [...base, ...range];
    if (lead && ids[0] !== undefined && out.includes(ids[0])) out = [ids[0], ...out.filter((x) => x !== ids[0])];
    return { ids: out, anchor, base, active: id };
  }
  if (ctrl) {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    return { ids: next, anchor: id, base: next, active: next.includes(id) ? id : next.at(-1) ?? null };
  }
  return { ids: [id], anchor: id, base: [], active: id };
}

export const nextTableSelection = (cur, id, mods = {}, rowIds = []) => nextTreeSelection(cur, id, mods, rowIds);
