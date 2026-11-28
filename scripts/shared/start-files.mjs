import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import { LAYOUT } from '../../src/shared/repo/layout.mjs';
import { glyphSvg } from '../../src/shared/desktop-kit/werkzeug-zeichen.mjs';
import { startCss, START_FILES, START_ICON } from '../../src/shared/server/suite/start-page.js';

const minifyCss = (css) => esbuild.transformSync(css, { loader: 'css', minify: true, legalComments: 'none' }).code;

export function writeStartFiles(root, dir) {
  const at = (rel) => path.join(root, ...rel.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  const svg = (rel) => fs.readFileSync(at(rel), 'utf8').replace(/<!--[\s\S]*?-->\s*/g, '');
  const files = {
    'start.css': minifyCss(startCss(fs.readFileSync(at(`${LAYOUT.shared.boot}/splash.css`), 'utf8'))),
    'logo-mono.svg': svg(`${LAYOUT.shared.assets}/logo-mono.svg`),
    'editor.svg': glyphSvg('editor', START_ICON).replace(/<!--[\s\S]*?-->\s*/g, ''),
    'devices.svg': glyphSvg('devices', START_ICON).replace(/<!--[\s\S]*?-->\s*/g, ''),
    'virtual.svg': glyphSvg('virtual', START_ICON).replace(/<!--[\s\S]*?-->\s*/g, ''),
  };
  for (const name of Object.keys(START_FILES)) {
    if (!files[name]) throw new Error(`Datei der Startseite fehlt im Build: ${name}`);
    fs.writeFileSync(path.join(dir, name), files[name]);
  }
}
