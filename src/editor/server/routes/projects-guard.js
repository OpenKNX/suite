import { StoreError, ID_RE } from '../store/projects.js';
import { parseStepHeader } from '../store/projects/history.js';
import { N_ } from '../../../shared/core/i18n.js';
import { sendError, windowOf, opOf } from './kit.js';

const P = '/api/projects';
const NOT_RECORDED = /^\/history\//i;

const PRODUCT_DATA = /^\/(model|icon|baggage|help)\/[^/]+\/[^/]+(\/.*)?$/;
const UPGRADE_FREE = /^\/upgrade\/jobs\/[^/]+$/;
export const LOCK_FREE = [
  ['POST', /^\/unlock$/],
  ['POST', /^\/lock$/],
  ['POST', /^\/close$/],
  ['POST', /^\/password(\/jobs)?$/],
  ['GET', /^\/password\/jobs\/[^/]+$/],
  ['GET', UPGRADE_FREE],
  ['DELETE', UPGRADE_FREE],
  ['DELETE', /^\/password\/jobs\/[^/]+$/],
  ['DELETE', /^\/?$/],
  ['GET', /^\/cover$/],
  ['HEAD', /^\/cover$/],
  ['GET', PRODUCT_DATA],
  ['HEAD', PRODUCT_DATA],
  ['POST', /^\/edit-session\/release$/],
];

export const EDIT_FREE = [
  ['POST', /^\/unlock$/],
  ['POST', /^\/close$/],
  ['POST', /^\/edit-session(\/heartbeat|\/release)?$/],
  ['POST', /^\/export$/],
  ['POST', /^\/share$/],
  ['POST', /^\/(export|share)\/jobs$/],
  ['DELETE', /^\/(export|share)\/jobs\/[^/]+$/],
  ['PUT', /^\/view$/],
  ['POST', /^\/duplicate$/],
  ['POST', /^\/backups$/],
  ['POST', /^\/catalog\/[^/]+\/global$/],
  ['POST', /^\/keyring$/],
  ['POST', /^\/devices\/[^/]+\/tunnels\/[^/]+\/keyring$/],
  ['POST', /^\/devices\/[^/]+\/application\/check(\/jobs)?$/],
  ['DELETE', /^\/devices\/[^/]+\/application\/check\/jobs\/[^/]+$/],
  ['POST', /^\/prepare$/],
  ['DELETE', /^\/prepare\/jobs\/[^/]+$/],
  ['POST', /^\/group-addresses\/references$/],
  ['POST', /^\/group-addresses\/import\/plan$/],
];
export const projectExportingError = () => new StoreError(409, 'Das Projekt wird gerade exportiert – es lässt sich danach wieder öffnen und bearbeiten.', { code: 'projectExporting' });
export const deviceBusyError = () => new StoreError(409, 'Das Gerät wird gerade programmiert – es lässt sich danach wieder bearbeiten.', { code: 'deviceBusy' });
export const PROGRAM_FIELDS = ['address', 'index', 'line', 'serialNumber', 'item', 'productRef', 'ipConfig', 'secureCommissioning', 'secureTunneling', 'ipSecurity', 'assignedIp', 'unicastBroadcastBlocking', 'rfRetransmitter'];
const DEVICE_BUSY_RE = /^\/devices\/([^/]+)\/(?:state|links|coms|application|reconstruct)(?:\/|$)/i;
export const isEditFree = (method, sub) => method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || EDIT_FREE.some(([m, re]) => m === method && re.test(sub));

export function projectGuards({ app, projects, deviceBusy, exportLock }) {
  const writing = new Map();
  const writesRunning = (prj) => writing.get(prj) ?? 0;
  const busyGuard = (check) => (req, res, next) => { try { check(req); next(); } catch (e) { sendError(req, res, e); } };
  const guardDevice = (prj, dev) => { if (deviceBusy?.(prj, dev)) throw deviceBusyError(); };
  const idsBelow = (node, id) => {
    const out = new Set();
    const walk = (n, inside) => {
      if (Array.isArray(n)) { for (const x of n) walk(x, inside); return; }
      if (!n || typeof n !== 'object') return;
      const here = inside || n.id === id;
      if (here && typeof n.id === 'string') out.add(n.id);
      for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v, here);
    };
    walk(node, false);
    return out;
  };
  const guardGroup = (prj, id) => {
    const project = projects.readProjectShared(prj);
    const ids = idsBelow(project.groupAddresses, id);
    ids.add(id);
    for (const d of project.devices ?? []) if (Object.values(d.links ?? {}).some((l) => l.some((g) => ids.has(g)))) guardDevice(prj, d.id);
  };

  app.param('prj', (req, res, next, prj) => {
    if (!ID_RE.test(prj)) return res.status(400).json({ error: req.t('Ungültige Projektkennung.') });
    if (!projects.exists(prj)) return res.status(404).json({ error: req.t('Projekt nicht gefunden.') });
    const base = `${P}/${prj}`.toLowerCase();
    const lower = req.path.toLowerCase();
    const inside = lower === base || lower.startsWith(`${base}/`);
    const sub = inside ? req.path.slice(base.length) : null;
    if (!((req.method === 'GET' || req.method === 'DELETE') && sub !== null && UPGRADE_FREE.test(sub))) { const busy = projects.workLockError?.(prj); if (busy) return sendError(req, res, busy); }
    if (!req.get('X-OpenKNX-Background') && !(sub !== null && /^\/edit-session\/(heartbeat|release)$/.test(sub))) { const at = projects.activityNow(); projects.touchActivity(prj, at); res.on('finish', () => projects.touchActivity(prj, at)); }
    if (inside && req.method === 'POST' && sub === '/edit-session/heartbeat' && projects.closedFor(prj, windowOf(req))) return sendError(req, res, projects.closedError(prj));
    if (!(sub !== null && LOCK_FREE.some(([m, re]) => m === req.method && re.test(sub))) && projects.lockState(prj).locked) {
      try { projects.getProject(prj); } catch (e) { return sendError(req, res, e); }
    }
    if (inside && req.method === 'POST' && (sub === '/edit-session' || sub === '/close') && exportLock?.active(prj)) return sendError(req, res, projectExportingError());
    if (inside && !isEditFree(req.method, sub)) {
      writing.set(prj, writesRunning(prj) + 1);
      let counted = true;
      const done = () => { if (!counted) return; counted = false; const n = writesRunning(prj) - 1; if (n > 0) writing.set(prj, n); else writing.delete(prj); };
      res.on('finish', done);
      res.on('close', done);
      if (exportLock?.active(prj)) return sendError(req, res, projectExportingError());
      try { projects.guardEdit(prj, windowOf(req)); } catch (e) {
        if (e?.extra?.code === 'editLocked' && req.method === 'POST' && /^\/upgrade-(schema|ets6)$/.test(sub)) {
          return sendError(req, res, new StoreError(409, N_('Das Projekt wird in einem anderen Fenster bearbeitet – dort muss es zuerst geschlossen werden, bevor das Schema angehoben werden kann.'), { code: 'upgradeEditLocked', prj }));
        }
        return sendError(req, res, e);
      }
      const busyDev = DEVICE_BUSY_RE.exec(sub)?.[1];
      if (busyDev && deviceBusy?.(prj, decodeURIComponent(busyDev))) return sendError(req, res, deviceBusyError());
      if (!NOT_RECORDED.test(sub)) return projects.historyScope({ prj, win: windowOf(req), op: opOf(req), step: parseStepHeader(req.get('X-OpenKNX-Step')), method: req.method, sub }, res, next);
    }
    next();
  });
  return { busyGuard, guardDevice, guardGroup, writesRunning };
}
