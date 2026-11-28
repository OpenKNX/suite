const VERSION_END = /^(.*?)[-_ ]v?(\d+(?:\.\d+)+(?:[-+][A-Za-z0-9.]+)?)$/;

export function zipParts(name, repository = '') {
  const stem = String(name ?? '').replace(/\.zip$/i, '');
  const m = VERSION_END.exec(stem);
  if (!m || !m[1]) return null;
  const prefix = m[1];
  const version = m[2];
  const repo = String(repository ?? '');
  const cands = [repo, repo.includes('-') ? repo.slice(repo.indexOf('-') + 1) : ''].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const c of cands) {
    if (prefix.length > c.length + 1 && prefix.slice(0, c.length + 1).toLowerCase() === `${c.toLowerCase()}-`) return { app: prefix.slice(0, c.length), variant: prefix.slice(c.length + 1) || null, version };
  }
  const i = prefix.indexOf('-');
  if (i > 0 && i < prefix.length - 1) return { app: prefix.slice(0, i), variant: prefix.slice(i + 1), version };
  return { app: prefix, variant: null, version };
}

export const zipVariant = (name, repository = '') => zipParts(name, repository)?.variant ?? null;

export function zipTitle(parts) {
  if (!parts) return '';
  return `${parts.app} ${parts.version}${parts.variant && parts.variant.toLowerCase() !== 'release' ? ` (${parts.variant})` : ''}`;
}
