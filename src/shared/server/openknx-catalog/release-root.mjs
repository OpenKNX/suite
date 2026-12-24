export function releaseRoot(entries) {
  const top = String(entries[0]?.name ?? '').split('/')[0];
  const root = `${top}/`;
  if (!top || !entries.every((e) => e.name.startsWith(root))) return '';
  return entries.some((e) => e.name.slice(root.length).toLowerCase().startsWith('data/')) ? root : '';
}
