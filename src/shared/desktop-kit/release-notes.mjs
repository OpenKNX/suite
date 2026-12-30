import { imageTagNamen, assetNamen } from './release-tag.mjs';

const ZEILEN = [
  ['OpenKNX-Suite', 'OpenKNX Suite'],
];
const SPALTEN = [
  ['Windows (x64) installer', [['-windows-x64-setup.exe', 'setup']]],
  ['Windows (x64) portable', [['-windows-x64.zip', 'exe']]],
  ['Linux (x86_64)', [['-linux-x86_64.deb', 'deb'], ['-linux-x86_64.rpm', 'rpm']]],
  ['macOS (Apple Silicon)', [['-mac-arm64.zip', 'app']]],
];

export const releaseTitel = (version, prerelease) => `OpenKNX Suite ${version}${prerelease ? ' (Test)' : ''}`;

export const releaseNoteText = (roh) => String(roh ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();

export function releaseNotes({ version, tag, prerelease, repo, image, assets, text }) {
  const dateien = assets ?? assetNamen(version);
  const base = `https://github.com/${repo}/releases/download/${tag}`;
  const blob = `https://github.com/${repo}/blob/${tag}`;
  const title = releaseTitel(version, prerelease);
  const zelle = (prog, links) => links.map(([endung, art]) => {
    const name = dateien.find((d) => d.startsWith(`${prog}-`) && d.endsWith(endung));
    return name ? `[${art}](${base}/${name})` : null;
  }).filter(Boolean).join(' · ') || '–';
  const tabelle = [
    `| | ${SPALTEN.map(([k]) => k).join(' | ')} |`,
    `|---|${SPALTEN.map(() => '---').join('|')}|`,
    ...ZEILEN.map(([prog, name]) => `| **${name}** | ${SPALTEN.map(([, links]) => zelle(prog, links)).join(' | ')} |`),
  ];
  const pulls = imageTagNamen(prerelease ? 'test' : 'echt', version).map((t) => `docker pull ${image}:${t}`);
  const paket = `https://github.com/orgs/${repo.split('/')[0]}/packages/container/package/${image.split('/').pop()}`;
  const zeilen = [];
  if (prerelease) zeilen.push('> **Pre-release** – this is a pre-release and may not be fully tested yet.  ', '> **Vorabversion** – dies ist eine Vorabversion und ggf. noch nicht final durchgetestet.', '');
  const note = releaseNoteText(text);
  if (note) zeilen.push(note, '');
  zeilen.push(
    '## Downloads',
    '',
    ...tabelle,
    '',
    `Installation and first start: [README (English)](${blob}/README.en.md) · [README (Deutsch)](${blob}/README.de.md)`,
    '',
    '## Docker',
    '',
    `Package: [${image.split('/').pop()}](${paket}) · platforms \`linux/amd64\` and \`linux/arm64\``,
    '',
    '```',
    ...pulls,
    '```',
    '',
  );
  return { title, body: zeilen.join('\n') };
}
