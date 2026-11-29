export function revealRow(row, block = 'nearest') {
  if (typeof row?.scrollIntoView !== 'function') return;
  const keep = [];
  for (let x = row.parentElement; x; x = x.parentElement) if (x.scrollWidth > x.clientWidth) keep.push([x, x.scrollLeft]);
  row.scrollIntoView({ block });
  for (const [x, left] of keep) x.scrollLeft = left;
}
export const centerRow = (row) => revealRow(row, 'center');
export function revealRowCentered(row) {
  if (typeof row?.scrollIntoView !== 'function') return;
  let box = null;
  for (let x = row.parentElement; x; x = x.parentElement) if (x.scrollHeight > x.clientHeight && x.clientHeight > 0) { box = x; break; }
  const view = box ? box.getBoundingClientRect() : { top: 0, height: globalThis.innerHeight || 0 };
  const r = row.getBoundingClientRect();
  if (view.height > 0 && r.height >= 0 && (r.top + r.bottom) / 2 >= view.top + view.height / 4 && (r.top + r.bottom) / 2 <= view.top + view.height * 3 / 4
    && r.top >= view.top && r.bottom <= view.top + view.height) return;
  revealRow(row, 'center');
}
export function revealGapCentered(before, after) {
  const one = after ?? before;
  if (!one) return;
  let box = null;
  for (let x = one.parentElement; x; x = x.parentElement) if (x.scrollHeight > x.clientHeight && x.clientHeight > 0) { box = x; break; }
  if (!box) { revealRowCentered(one); return; }
  const view = box.getBoundingClientRect();
  const y = before && after ? Math.round((before.getBoundingClientRect().bottom + after.getBoundingClientRect().top) / 2)
    : after ? after.getBoundingClientRect().top : before.getBoundingClientRect().bottom;
  if (y >= view.top + view.height / 4 && y <= view.top + view.height * 3 / 4) return;
  box.scrollTop += Math.round(y - (view.top + view.height / 2));
}
