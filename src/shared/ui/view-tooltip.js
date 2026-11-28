
function paneLine(x, t) {
  if (!x?.kind) return null;
  let s = x.selection ? t('{kind} – {selection}', { kind: x.kind, selection: x.selection }) : x.kind;
  if (x.selection && x.tab) s = t('{text} · {tab}', { text: s, tab: x.tab });
  if (x.selection && x.page) s = t('{text} › {page}', { text: s, page: x.page });
  return s;
}

export function viewTooltipText({ title, upper = null, lower = null, dir = 'h' } = {}, t) {
  const up = paneLine(upper, t);
  if (!up) return title;
  if (!lower) return [title, up].join('\n');
  const lines = [title, dir === 'v' ? t('Links: {text}', { text: up }) : t('Oben: {text}', { text: up })];
  const lo = paneLine(lower, t);
  if (lo) lines.push(dir === 'v' ? t('Rechts: {text}', { text: lo }) : t('Unten: {text}', { text: lo }));
  lines.push(dir === 'v' ? t('Geteilt: nebeneinander') : t('Geteilt: übereinander'));
  return lines.join('\n');
}
