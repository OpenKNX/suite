const MAX_BODY = 20000;

export function safeUrl(text) {
  if (typeof text !== 'string') return null;
  try { const u = new URL(text.trim()); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; }
}

export function normalizeAppId(text) {
  const s = String(text ?? '').trim().toUpperCase();
  const m = /^\$?([0-9A-Z]{2,8})$/.exec(s);
  return m ? `$${m[1]}` : null;
}

export const isReleaseLabel = (label) => /^release/i.test(String(label ?? '').trim());

export function parseVersion(text) {
  const s = String(text ?? '').trim();
  const m = /(?:^|[^0-9A-Za-z])[vV]?(\d+(?:\.\d+){1,3})/.exec(s) ?? /^[vV]?(\d+)(?![0-9A-Za-z])/.exec(s);
  if (!m) return null;
  return { parts: m[1].split('.').map(Number), text: m[1] };
}

const partsOf = (v) => (typeof v === 'string' ? parseVersion(v)?.parts : Array.isArray(v) ? v : v?.parts) ?? null;

export function compareVersion(a, b) {
  const pa = partsOf(a);
  const pb = partsOf(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const text = (v) => (typeof v === 'string' ? v : '');
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : null);
const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

function normalizeAsset(a) {
  const digest = /^sha256:([0-9a-f]{64})$/i.exec(text(a?.digest));
  return { name: text(a?.name), size: num(a?.size), sha256: digest ? digest[1].toLowerCase() : null, updatedAt: isoOrNull(a?.updated_at), url: safeUrl(a?.browser_download_url) };
}

function normalizeRelease(r) {
  const tag = text(r?.tag_name);
  const v = parseVersion(tag) ?? parseVersion(text(r?.name));
  return {
    tag, name: text(r?.name) || tag, version: v?.text ?? null, parts: v?.parts ?? null, prerelease: r?.prerelease === true,
    publishedAt: isoOrNull(r?.published_at), url: safeUrl(r?.html_url), body: text(r?.body).slice(0, MAX_BODY),
    assets: Array.isArray(r?.assets) ? r.assets.filter((a) => a && typeof a === 'object').map(normalizeAsset) : [],
  };
}

export function byNewest(a, b) {
  if (a.parts && !b.parts) return -1;
  if (!a.parts && b.parts) return 1;
  const c = a.parts && b.parts ? compareVersion(a.parts, b.parts) : 0;
  if (c) return -c;
  const d = (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0);
  return d || a.tag.localeCompare(b.tag);
}

export function buildCatalog({ applications = null, releases = null } = {}) {
  const repos = releases?.data && typeof releases.data === 'object' ? releases.data : {};
  const make = (repository, extra) => {
    const r = repos[repository] ?? {};
    return {
      key: repository, repository, description: text(extra?.Description) || text(r.description), helpThread: safeUrl(extra?.HelpThread), repoUrl: safeUrl(r.repo_url), archived: r.archived === true,
      listed: Boolean(extra), appIds: [], releases: (Array.isArray(r.releases) ? r.releases : []).filter((x) => x && typeof x === 'object').map(normalizeRelease).sort(byNewest),
    };
  };
  const apps = [];
  const byRepo = new Map();
  for (const entry of Array.isArray(applications?.Repositories) ? applications.Repositories : []) {
    if (typeof entry?.Repository !== 'string' || byRepo.has(entry.Repository)) continue;
    const app = make(entry.Repository, entry);
    for (const a of Array.isArray(entry.Apps) ? entry.Apps : []) {
      const appId = normalizeAppId(a?.AppId);
      const label = text(a?.Label).trim();
      if (appId && !app.appIds.some((x) => x.appId === appId)) app.appIds.push({ appId, label, prerelease: !isReleaseLabel(label) });
    }
    byRepo.set(entry.Repository, app);
    apps.push(app);
  }
  for (const repository of Object.keys(repos).sort((a, b) => a.localeCompare(b))) {
    if (!byRepo.has(repository)) { const app = make(repository, null); byRepo.set(repository, app); apps.push(app); }
  }

  const byAppId = new Map();
  for (const app of apps) for (const a of app.appIds) if (!byAppId.has(a.appId)) byAppId.set(a.appId, { app, label: a.label, prerelease: a.prerelease });

  const appOf = (appId) => byAppId.get(normalizeAppId(appId)) ?? null;
  function latestFor(appId, { includePrerelease } = {}) {
    const hit = appOf(appId);
    if (!hit) return null;
    const pre = includePrerelease ?? hit.prerelease;
    return hit.app.releases.find((r) => r.parts && (pre || !r.prerelease)) ?? null;
  }
  return { apps, appOf, latestFor, releasesOf: (repository) => byRepo.get(repository)?.releases ?? [] };
}
