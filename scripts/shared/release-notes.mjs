import { readdirSync, writeFileSync } from 'node:fs';
import { releaseNotes } from '../../src/shared/desktop-kit/release-notes.mjs';
import { isMain } from '../../src/shared/repo/main.mjs';

if (isMain(import.meta.url)) {
  try {
    const e = process.env;
    for (const k of ['TAG', 'VERSION', 'REPO', 'IMAGE']) if (!e[k]) throw new Error(`Umgebungsvariable ${k} fehlt.`);
    const assets = e.ASSETS_DIR ? readdirSync(e.ASSETS_DIR).filter((f) => f.endsWith('.zip')).sort() : undefined;
    const { title, body } = releaseNotes({ version: e.VERSION, tag: e.TAG, prerelease: e.PRERELEASE === 'true', repo: e.REPO, image: e.IMAGE, assets });
    writeFileSync(process.argv[2] ?? 'notes.md', body);
    process.stdout.write(`${title}\n`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
