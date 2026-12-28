import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { desktopEntryText } from '../../src/shared/desktop-kit/linux-desktop-entry.mjs';
import { shQuote } from '../../src/shared/desktop-kit/cross.mjs';
import { builderArgs } from '../../src/shared/desktop-kit/stamp.mjs';
import { STUFEN, stufeSvg } from '../../src/shared/desktop-kit/werkzeug-zeichen.mjs';
import { linuxPaketName, LINUX_PAKET_ARTEN } from '../../src/shared/desktop-kit/release-tag.mjs';
import { PAKETART_DATEI } from '../../src/shared/server/suite/update-check.js';
import { linuxEntries } from '../../src/suite/desktop/launch.mjs';
import { suiteStufeSvg } from '../../src/suite/desktop/symbol.mjs';
import { KNX_PAIRS } from '../../src/editor/server/usb/knx-hid.mjs';
import { VID, BRIDGES } from '../../src/devices/usb/usb-ids.mjs';

export const PAKET = 'openknx-suite';
export const ORT = `/opt/${PAKET}`;
export const PROGRAMM = `${ORT}/${PAKET}`;
export const UDEV_DATEI = '/usr/lib/udev/rules.d/70-openknx-suite.rules';
export const SYMBOL_GROESSEN = Object.freeze([16, 24, 32, 48, 64, 128, 256, 512]);
const ZUTATEN = 'zutaten';

export function paketVersion(version) {
  const m = /^(\d{4}\.\d{2}\.\d{2})-(\d{4})$/.exec(version);
  if (!m) throw new Error(`Version ${version}: erwartet JJJJ.MM.TT-hhmm`);
  return { version: m[1], revision: m[2] };
}

export const paketNamen = (version) => LINUX_PAKET_ARTEN.map((art) => linuxPaketName(version, art));

export function symbolSvg(name, n, logo) {
  const T = STUFEN.some((s) => s.T === n) ? n : 256;
  return name === 'start' ? suiteStufeSvg(T, logo) : stufeSvg(name, T);
}

export async function renderLinuxSymbole(dir, { logo, render }) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const { id, window: name } of linuxEntries()) {
    const pngs = await render(Object.fromEntries(SYMBOL_GROESSEN.map((n) => [n, symbolSvg(name, n, logo)])));
    fs.mkdirSync(path.join(dir, id), { recursive: true });
    for (const n of SYMBOL_GROESSEN) fs.writeFileSync(path.join(dir, id, `${n}.png`), pngs[n]);
  }
}

export function desktopDateien() {
  return Object.fromEntries(linuxEntries().map((e) => [`${e.id}.desktop`, desktopEntryText({ ...e, appImage: PROGRAMM, iconPath: e.id, categories: 'Development;' })]));
}

const hex = (n) => n.toString(16).padStart(4, '0');

export function udevRegel() {
  const zeile = (subsystem, vid, pids) => [`SUBSYSTEM=="${subsystem}"`, `ATTRS{idVendor}=="${hex(vid)}"`, ...(pids.length ? [`ATTRS{idProduct}=="${pids.map(hex).join('|')}"`] : []), 'TAG+="uaccess"'].join(', ');
  const jeVid = (paare) => {
    const m = new Map();
    for (const [vid, pid] of paare) m.set(vid, [...(m.get(vid) ?? []), ...(pid === null ? [] : [pid])]);
    return [...m];
  };
  return [
    '# OpenKNX Suite: access for the logged-in user',
    '# KNX USB interfaces',
    ...jeVid(KNX_PAIRS).map(([vid, pids]) => zeile('hidraw', vid, pids)),
    '# Serial ports of OpenKNX devices (RP2040/RP2350, ESP32, USB-UART bridges)',
    ...jeVid([[VID.RASPBERRY_PI, null], [VID.ESPRESSIF, null], ...BRIDGES.map((b) => [b.vid, b.pid])]).map(([vid, pids]) => zeile('tty', vid, pids)),
    '',
  ].join('\n');
}

const UDEV_NEU = [
  'if command -v udevadm >/dev/null 2>&1; then',
  '  udevadm control --reload >/dev/null 2>&1 || true',
  '  udevadm trigger --action=change --subsystem-match=hidraw --subsystem-match=tty >/dev/null 2>&1 || true',
  'fi',
];

export const NACH_INSTALLATION = [
  '#!/bin/sh',
  `SANDBOX='${ORT}/chrome-sandbox'`,
  'if [ -L /proc/self/ns/user ] && unshare --user true >/dev/null 2>&1; then',
  '  chmod 0755 "$SANDBOX" || true',
  'else',
  '  chmod 4755 "$SANDBOX" || true',
  'fi',
  'if apparmor_status --enabled >/dev/null 2>&1; then',
  `  PROFILE='${ORT}/resources/apparmor-profile'`,
  `  TARGET='/etc/apparmor.d/${PAKET}'`,
  '  if apparmor_parser --skip-kernel-load --debug "$PROFILE" >/dev/null 2>&1; then',
  '    cp -f "$PROFILE" "$TARGET"',
  '    if ! { [ -x /usr/bin/ischroot ] && /usr/bin/ischroot; }; then',
  '      apparmor_parser --replace --write-cache --skip-read-cache "$TARGET" || true',
  '    fi',
  '  fi',
  'fi',
  ...UDEV_NEU,
  'exit 0',
  '',
].join('\n');

export const NACH_ENTFERNEN = [
  '#!/bin/sh',
  'case "$1" in',
  '  0|remove|purge) ;;',
  '  *) exit 0 ;;',
  'esac',
  `TARGET='/etc/apparmor.d/${PAKET}'`,
  'if [ -f "$TARGET" ]; then',
  '  if apparmor_status --enabled >/dev/null 2>&1; then apparmor_parser --remove "$TARGET" >/dev/null 2>&1 || true; fi',
  '  rm -f "$TARGET"',
  'fi',
  ...UDEV_NEU,
  'exit 0',
  '',
].join('\n');

const DEB = ['libasound2t64 | libasound2', 'libatk-bridge2.0-0t64 | libatk-bridge2.0-0', 'libatk1.0-0t64 | libatk1.0-0', 'libatspi2.0-0t64 | libatspi2.0-0', 'libc6', 'libcairo2', 'libcups2t64 | libcups2',
  'libdbus-1-3', 'libexpat1', 'libgbm1', 'libglib2.0-0t64 | libglib2.0-0', 'libgtk-3-0t64 | libgtk-3-0', 'libnotify4', 'libnspr4', 'libnss3', 'libpango-1.0-0', 'libudev1', 'libx11-6', 'libxcb1',
  'libxcomposite1', 'libxdamage1', 'libxext6', 'libxfixes3', 'libxkbcommon0', 'libxrandr2', 'xdg-utils'];
const RPM = ['libasound.so.2', 'libatk-1.0.so.0', 'libatk-bridge-2.0.so.0', 'libatspi.so.0', 'libcairo.so.2', 'libcups.so.2', 'libdbus-1.so.3', 'libexpat.so.1', 'libgbm.so.1', 'libgio-2.0.so.0',
  'libglib-2.0.so.0', 'libgobject-2.0.so.0', 'libgtk-3.so.0', 'libnotify.so.4', 'libnspr4.so', 'libnss3.so', 'libnssutil3.so', 'libpango-1.0.so.0', 'libsmime3.so', 'libudev.so.1', 'libX11.so.6',
  'libxcb.so.1', 'libXcomposite.so.1', 'libXdamage.so.1', 'libXext.so.6', 'libXfixes.so.3', 'libxkbcommon.so.0', 'libXrandr.so.2'].map((n) => `${n}()(64bit)`);

export function paketKonfiguration(build, version) {
  const v = paketVersion(version);
  const [deb, rpm] = paketNamen(version);
  const ids = linuxEntries().map((e) => e.id);
  const fpm = [
    `--version=${v.version}`, `--iteration=${v.revision}`,
    `--exclude=usr/share/applications/${PAKET}.desktop`, `--exclude=usr/share/icons/hicolor/*/apps/${PAKET}.png`,
    ...ids.map((id) => `${ZUTATEN}/${id}.desktop=/usr/share/applications/${id}.desktop`),
    ...ids.flatMap((id) => SYMBOL_GROESSEN.map((n) => `${ZUTATEN}/symbole/${id}/${n}.png=/usr/share/icons/hicolor/${n}x${n}/apps/${id}.png`)),
    `${ZUTATEN}/udev.rules=${UDEV_DATEI}`,
    `${ZUTATEN}/${PAKET}=/usr/bin/${PAKET}`,
  ];
  const art = (name) => `${ZUTATEN}/paketart-${name}=${ORT}/resources/${PAKETART_DATEI}`;
  const skripte = { afterInstall: `${ZUTATEN}/nach-installation.sh`, afterRemove: `${ZUTATEN}/nach-entfernen.sh` };
  return {
    ...build,
    productName: PAKET,
    extraMetadata: { homepage: 'https://github.com/OpenKNX/suite', desktopName: `${ids[0]}.desktop` },
    linux: {
      ...build.linux, target: ['deb', 'rpm'].map((target) => ({ target, arch: ['x64'] })), publish: null, syncDesktopName: false,
      maintainer: 'OpenKNX', vendor: 'OpenKNX', synopsis: 'OpenKNX Suite', description: 'Editor, device manager and virtual KNX bus of OpenKNX in one program',
    },
    deb: { artifactName: deb, packageName: PAKET, packageCategory: 'electronics', depends: DEB, recommends: [], ...skripte, fpm: [...fpm, art('deb'), `${ZUTATEN}/LICENSE=/usr/share/doc/${PAKET}/copyright`] },
    rpm: { artifactName: rpm, packageName: PAKET, depends: [...RPM, 'xdg-utils'], ...skripte, fpm: ['--rpm-rpmbuild-define=_build_id_links none', `--directories=${ORT}`, ...fpm, art('rpm')] },
  };
}

export function packSkript({ quelle, zutaten, out, cli, stamp }) {
  const q = shQuote;
  return [
    'set -eu', 'umask 022', 'work=$(mktemp -d)', 'trap \'rm -rf "$work"\' EXIT', 'mkdir "$work/projekt"', 'cd "$work/projekt"',
    `cp -r ${['app', 'payload', 'resources', 'package.json'].map((n) => q(`${quelle}/${n}`)).join(' ')} .`,
    `cp -r ${q(zutaten)} ${ZUTATEN}`,
    'find . -type d -exec chmod 755 {} +', 'find . -type f -exec chmod 644 {} +',
    `ln -s ${q(PROGRAMM)} ${ZUTATEN}/${PAKET}`,
    `OPENKNX_BUILD=${q(stamp.version)} node ${q(cli)} --projectDir . --config ${ZUTATEN}/builder.json --linux --x64 ${builderArgs(stamp).map(q).join(' ')} -c.directories.output="$work/out" --publish never`,
    `mkdir -p ${q(out)}`, `cp "$work"/out/*.deb "$work"/out/*.rpm ${q(out)}/`,
  ].join('\n');
}

export function schreibeZutaten(dir, { build, version, symbole, lizenz }) {
  fs.mkdirSync(dir, { recursive: true });
  const texte = { ...desktopDateien(), 'builder.json': JSON.stringify(paketKonfiguration(build, version), null, 2), 'udev.rules': udevRegel(), 'nach-installation.sh': NACH_INSTALLATION, 'nach-entfernen.sh': NACH_ENTFERNEN, LICENSE: lizenz,
    ...Object.fromEntries(LINUX_PAKET_ARTEN.map((art) => [`paketart-${art}`, `${art}\n`])) };
  for (const [name, text] of Object.entries(texte)) fs.writeFileSync(path.join(dir, name), text);
  for (const { id } of linuxEntries()) {
    fs.mkdirSync(path.join(dir, 'symbole', id), { recursive: true });
    for (const n of SYMBOL_GROESSEN) {
      const quelle = path.join(symbole, id, `${n}.png`);
      if (!fs.existsSync(quelle)) throw new Error(`Symbol fehlt: ${quelle} (entsteht beim Bau der App-Stufe, renderLinuxSymbole)`);
      fs.copyFileSync(quelle, path.join(dir, 'symbole', id, `${n}.png`));
    }
  }
}

const IMAGE = 'openknx-suite-paketbau';
const DOCKERFILE = `FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends rpm binutils xz-utils ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /tools
COPY package.json package-lock.json ./
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund
`;

function aufruf(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.error) throw new Error(`${cmd} nicht gefunden (${r.error.message})`);
  if (r.status !== 0) throw new Error(`${cmd} ${args[0]} fehlgeschlagen (Code ${r.status})`);
}

export function paketProbleme({ platform = process.platform, probe = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore' }).status === 0 } = {}) {
  if (platform === 'win32') return probe('docker', ['version']) ? [] : ['Docker läuft nicht (Docker Desktop starten); darin werden die Linux-Pakete gebaut.'];
  if (platform !== 'linux') return ['Die Linux-Pakete lassen sich nur unter Linux oder unter Windows mit Docker bauen.'];
  return [['rpmbuild', 'rpm'], ['ar', 'binutils'], ['xz', 'xz-utils']].filter(([cmd]) => !probe(cmd, ['--version'])).map(([cmd, paket]) => `${cmd} fehlt (sudo apt-get install ${paket}).`);
}

export async function paketeBauen({ desktop, work, out, tools, stamp, symbole, lizenz, platform = process.platform }) {
  if (!['win32', 'linux'].includes(platform)) throw new Error('Die Linux-Pakete entstehen unter Linux (fpm lädt electron-builder, rpmbuild muss installiert sein) oder unter Windows mit Docker.');
  const zutaten = path.join(work, ZUTATEN);
  const fertig = path.join(work, 'pakete');
  const { build } = JSON.parse(fs.readFileSync(path.join(desktop, 'package.json'), 'utf8'));
  schreibeZutaten(zutaten, { build, version: stamp.version, symbole, lizenz });
  if (platform === 'linux') {
    aufruf('bash', ['-c', packSkript({ quelle: desktop, zutaten, out: fertig, cli: path.join(tools, 'node_modules', 'electron-builder', 'cli.js'), stamp })]);
  } else {
    const kontext = path.join(work, 'image');
    fs.mkdirSync(kontext, { recursive: true });
    fs.mkdirSync(fertig, { recursive: true });
    fs.writeFileSync(path.join(kontext, 'Dockerfile'), DOCKERFILE);
    for (const n of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(tools, n), path.join(kontext, n));
    aufruf('docker', ['build', '-t', IMAGE, kontext]);
    aufruf('docker', ['run', '--rm', '-v', `${desktop}:/quelle:ro`, '-v', `${zutaten}:/zutaten:ro`, '-v', `${fertig}:/fertig`, '-v', `${IMAGE}-cache:/root/.cache`, IMAGE,
      'bash', '-c', packSkript({ quelle: '/quelle', zutaten: '/zutaten', out: '/fertig', cli: '/tools/node_modules/electron-builder/cli.js', stamp })]);
  }
  const namen = paketNamen(stamp.version);
  fs.mkdirSync(out, { recursive: true });
  for (const n of namen) fs.copyFileSync(path.join(fertig, n), path.join(out, n));
  return namen;
}
