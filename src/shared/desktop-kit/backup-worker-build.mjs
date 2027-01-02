import path from 'node:path';
import { repoRoot } from '../repo/root.mjs';
import { LAYOUT } from '../repo/layout.mjs';

export const BACKUP_WORKER_NAME = 'settings-backup-worker.mjs';

export async function bundleBackupWorker(outfile) {
  const { default: esbuild } = await import('esbuild');
  await esbuild.build({
    entryPoints: [path.join(repoRoot(import.meta.url), ...LAYOUT.shared.settingsBackupWorker.split('/'))],
    bundle: true, format: 'esm', platform: 'node', target: 'node24', minify: true, legalComments: 'none', outfile, logLevel: 'error',
  });
  return outfile;
}
