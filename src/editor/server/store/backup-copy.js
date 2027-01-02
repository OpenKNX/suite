
import { isFileFault } from '../../../shared/server/settings-backup/project-copy.js';

export function createProjectCopy({ projects }) {
  async function plan({ settings, copied }) {
    if (!settings.copyProjects) return [];
    const files = new Set(Object.keys(copied).map((key) => key.slice(0, key.lastIndexOf('/'))));
    return (await projects.backupFilesForCopy())
      .filter((b) => b.code || (b.indexed ? !Object.hasOwn(copied, `${b.prj}/${b.file}/${b.created}`) : !files.has(`${b.prj}/${b.file}`)))
      .map((b) => ({ key: b.code ? b.prj : `${b.prj}/${b.file}/${b.created}`, project: b }));
  }
  return { id: 'projects', plan };
}

export function connectProjectCopy({ projects, settingsBackup: { store, runner } }) {
  const boxes = (s) => ({ copy: s.copyProjects, encrypt: s.encryptProjects });
  const read = () => { try { return boxes(store.get()); } catch { return null; } };
  let last = read();
  runner.addStep(createProjectCopy({ projects }));
  const offs = [
    projects.onBackupCreated(() => { if (read()?.copy !== false) void runner.poke(); }),
    projects.onBackupRemoved(() => { if (isFileFault(runner.stepFailure('projects')?.code)) void runner.poke(); }),
    store.onChange((s) => {
      const now = boxes(s);
      const changed = now.copy !== last?.copy || (now.copy && now.encrypt !== last.encrypt);
      last = now;
      if (changed) void runner.poke();
    }),
  ];
  return () => { for (const off of offs) off(); };
}
