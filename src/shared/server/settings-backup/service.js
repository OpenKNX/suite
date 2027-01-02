import { dataLayout } from '../../repo/data-layout.mjs';
import { createLocalFolders } from '../local-folders.js';
import { createSettingsBackupHttp } from './http.js';
import { createSettingsBackup } from './runner.js';
import { createUtilitySpawn } from './spawn.js';
import { createSettingsBackupStore } from './store.js';

export function createSettingsBackupService({ dataDir, log = () => {}, folders = createLocalFolders(), utilityProcess = null, localOnly = false, ...options }) {
  const { settingsBackup: file, settingsBackupBak: bak } = dataLayout(dataDir).shared;
  const store = createSettingsBackupStore({ file, bak });
  const runner = createSettingsBackup({ dataDir, store, log, ...(utilityProcess && { spawn: createUtilitySpawn({ utilityProcess }) }), ...options });
  let stopped = false;
  const checkTarget = (dir) => (stopped ? Promise.resolve({ ok: false, code: 'stopped' }) : runner.checkTarget(dir));
  return {
    store, runner,
    http: createSettingsBackupHttp({ store, runner: { ...runner, checkTarget }, folders, log, localOnly }),
    start() { stopped = false; runner.start(); },
    stop() { stopped = true; runner.stop(); },
    onChange(fn) {
      const offs = [store.onChange(() => fn()), runner.onStatus(() => fn())];
      return () => { for (const off of offs) off(); };
    },
  };
}
