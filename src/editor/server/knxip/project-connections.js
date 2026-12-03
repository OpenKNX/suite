import { CONNECTION_AUTO } from '../../../shared/core/knxip.js';
import { cloudSerialOf } from '../../../shared/core/cloud-connect.js';

const KEY_RE = /^(tunnel:[0-9.]{7,15}:\d{1,5}|routing:[^\0\r\n]{1,200})$/;

export const validProjectChoice = (key) => key === null || key === CONNECTION_AUTO || (typeof key === 'string' && (KEY_RE.test(key) || cloudSerialOf(key) !== null));

export function createProjectConnections({ onForget = null } = {}) {
  const map = new Map();
  return {
    get: (prj) => map.get(prj) ?? null,
    set(prj, key) {
      if (typeof prj !== 'string' || !prj) return;
      if (key === null || key === undefined || key === CONNECTION_AUTO) map.delete(prj); else map.set(prj, key);
    },
    forget: (prj) => { map.delete(prj); try { onForget?.(prj); } catch { } },
    choices: () => Object.fromEntries(map),
  };
}
