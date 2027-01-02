import fs from 'node:fs';
import { knxprojId, knxprojProtection } from '../knxproj-protection.js';
import { retrySync } from '../rename-retry.mjs';
import { stampOf } from './target.js';
import { readContent } from './zip-file.js';

const OWN_FILE = /^\d{4}-\d\d-\d\d \d\d-\d\d (automatisch|manuell)( \d+)?\.knxproj$/;
export const aboutProject = ({ prj, file }) => `project ${prj}${file ? `, ${OWN_FILE.test(file) ? file : 'file with a custom name'}` : ''}`;
export const isFileFault = (code) => code === 'plainOfEncrypted' || code === 'unknownFile';

export function projectZip({ prj, etsId, encrypted, vault, path: file, created, code }, { encryptProjects, fsImpl = fs } = {}) {
  const failure = (c, cause) => Object.assign(new Error(`settings backup project: ${c}`, cause && { cause }), { code: c, project: prj });
  if (code) throw failure(code);
  let data;
  try { data = readContent({ path: file }, { ...fsImpl, openSync: (...args) => retrySync(() => fsImpl.openSync(...args)) }); } catch (e) {
    if (e?.cause?.code === 'ENOENT') return null;
    throw failure(e?.code ?? 'contentBusy', e);
  }
  const state = knxprojProtection(data);
  const id = etsId ?? knxprojId(data);
  if (!state || !id) throw failure('unknownFile');
  const encrypt = state === 'plain' && encryptProjects === true;
  if (state === 'plain' && !encrypt && (encrypted || fsImpl.existsSync(vault))) throw failure('plainOfEncrypted');
  const short = id.replace('-', '').toUpperCase();
  const base = `openknx-editor-project-${short}-${stampOf(new Date(created))}`;
  return { sub: `editor/projects/${short}`, name: `${base}.zip`, entries: [{ name: `${base}.knxproj`, data, store: true }], encrypt, mark: { type: 'project', project: id.toUpperCase(), created: new Date(created).toISOString() } };
}
