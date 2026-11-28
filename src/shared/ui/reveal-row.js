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
