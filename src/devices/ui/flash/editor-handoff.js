import { t } from '../../../shared/ui/i18n.js';
import { etsVersion } from '../../../shared/core/format.js';
import { errorText } from '../labels.js';
import { appVersionOfProject, firmwareOfProject } from '../devices-found.js';

export class HandoffError extends Error {
  constructor(code, status = 0, detail = '') { super(detail || code); this.name = 'HandoffError'; this.code = code; this.status = status; this.detail = detail; }
}

export function handoffText(e) {
  if (e?.name !== 'HandoffError') return errorText(e);
  if (e.code === 'network') return t('Der Editor ist nicht erreichbar.');
  return e.detail ? t('Die Produktdatenbank konnte nicht in den Editor geladen werden: {reason}', { reason: e.detail }) : t('Die Produktdatenbank konnte nicht in den Editor geladen werden.');
}

const shownEntry = (e) => ({ name: e.products?.[0]?.name || e.apps?.[0]?.name || null, version: e.apps?.[0]?.version != null ? etsVersion(e.apps[0].version) : null, file: e.file || null });

export function projectOfNode(node) {
  const p = (node?.found ?? node?.live ?? null)?.project ?? null;
  if (!p?.projectId || typeof p.id !== 'string') return null;
  const prefix = `project:${p.projectId}:`;
  if (!p.id.startsWith(prefix)) return null;
  return { projectId: p.projectId, etsId: p.id.slice(prefix.length), address: p.address ?? null, firmware: firmwareOfProject(p), appVersion: appVersionOfProject(p) };
}

export function createEditorHandoff({ fetchImpl = (...a) => globalThis.fetch(...a), headers = () => ({}), base = '../editor/' } = {}) {
  let suite = false;

  async function send(path, init) {
    let res;
    try { res = await fetchImpl(`${base}api/${path}`, { cache: 'no-store', credentials: 'same-origin', ...init }); } catch (e) { throw new HandoffError('network', 0, e?.message ?? ''); }
    let data = null;
    try { data = await res.json(); } catch { }
    return { status: res.status, ok: res.ok, data };
  }
  const fail = (r) => {
    const detail = String(r.data?.error ?? r.data?.message ?? '');
    return new HandoffError(r.status === 409 || r.status === 422 ? 'rejected' : 'error', r.status, detail);
  };

  async function toCatalog({ blob, name }) {
    const form = new FormData();
    form.append('file', blob, name);
    const r = await send('catalog', { method: 'POST', headers: { ...headers() }, body: form });
    const first = Array.isArray(r.data) ? r.data[0] : null;
    if (first?.ok === true && first.entry?.id) return { pid: first.entry.id, status: 'added' };
    if (first?.conflict?.identical === true && first.conflict.entries?.[0]?.id) return { pid: first.conflict.entries[0].id, status: 'identical' };
    const other = first?.superseded?.entries?.[0] ?? (first?.conflict?.identical === true ? null : first?.conflict?.entries?.[0]);
    if (other?.id) return { pid: other.id, status: first.superseded ? 'superseded' : 'present', entry: shownEntry(other) };
    throw fail({ ...r, data: first?.error ? { error: first.error } : r.data });
  }

  async function catalogHas({ manufacturerId, appIds = [], version } = {}) {
    const v = /^(\d+)\.(\d+)$/.exec(String(version ?? ''));
    if (!manufacturerId || !appIds.length || !v) return null;
    let r;
    try { r = await send('catalog', { method: 'GET', headers: { ...headers() } }); } catch { return null; }
    if (!r.ok || !Array.isArray(r.data)) return null;
    const byte = (Number(v[1]) << 4) | Number(v[2]);
    const apps = r.data.filter((e) => e?.manufacturerId === manufacturerId).flatMap((e) => e.apps ?? []);
    return appIds.every((id) => apps.some((a) => Number(a.number) === Number.parseInt(String(id).slice(1), 16) && Number(a.version) === byte));
  }

  const lockedProject = (r) => r.status === 423 || (r.status === 409 && [r.data?.code, r.data?.error?.code, r.data?.error].includes('editLocked'));

  async function toProject(projectId, pid) {
    const r = await send(`projects/${encodeURIComponent(projectId)}/catalog`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ pid }) });
    if (r.ok) return false;
    if (lockedProject(r)) return true;
    const c = r.data?.conflict;
    if (r.status === 409 && c && (c.identical === true || (c.entries ?? []).some((e) => e?.id === pid))) return false;
    throw fail(r);
  }

  return {
    get suite() { return suite; },
    setSuite(flag) { suite = flag === true; },
    offered: (project) => suite && Boolean(project?.projectId && project?.etsId),
    toCatalog,
    catalogHas,
    async load({ blob, name, projectId }) {
      const { pid } = await toCatalog({ blob, name });
      const projectSkipped = await toProject(projectId, pid);
      return { pid, projectSkipped };
    },
    deviceUrl: ({ projectId, etsId }) => `${base}#/prj/${encodeURIComponent(projectId)}/dev/${encodeURIComponent(etsId)}/app`,
  };
}
