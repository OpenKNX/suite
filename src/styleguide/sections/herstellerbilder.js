import { el } from '../../shared/ui/dom.js';
import { createUiSelect } from '../../shared/ui/ui-select.js';
import { sample, frame } from './helfer.js';

const svgUrl = (w, h, inner) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`)}`;
const VENDOR = {
  lampe: svgUrl(32, 32, '<circle cx="16" cy="13" r="9" fill="none" stroke="#000" stroke-width="3"/><path d="M12 24h8M13 29h6" stroke="#000" stroke-width="3"/>'),
  jalousie: svgUrl(32, 32, '<path d="M3 5h26M5 11h22M5 17h22M5 23h22" stroke="#222" stroke-width="3"/>'),
  heizung: svgUrl(32, 32, '<path d="M6 6v20M13 6v20M20 6v20M27 6v20" stroke="#8c1010" stroke-width="4"/>'),
  flaeche: svgUrl(160, 16, '<path d="M0 15L40 9L80 12L120 4L160 7" fill="none" stroke="#7a8a99" stroke-width="2"/>'),
  taster: svgUrl(32, 32, '<rect x="5" y="3" width="22" height="26" fill="none" stroke="#000" stroke-width="3"/><circle cx="16" cy="16" r="6" fill="#49a32b"/>'),
  code: svgUrl(32, 32, '<rect width="32" height="32" fill="#fff"/><path d="M4 4h9v9H4zM19 4h9v9h-9zM4 19h9v9H4zM19 19h4v4h-4zM24 24h4v4h-4z" fill="#000"/>'),
  sonne: svgUrl(32, 32, '<circle cx="16" cy="16" r="10" fill="#f5a623"/>'),
  ventil: svgUrl(32, 32, '<path d="M4 8l24 16V8L4 24z" fill="#14206e"/><path d="M16 16V4M10 4h12" stroke="#000" stroke-width="3"/>'),
  schema: svgUrl(260, 90, '<rect x="80" y="10" width="100" height="70" fill="none" stroke="#000" stroke-width="2"/><path d="M10 30h70M10 60h70M180 45h70" stroke="#000" stroke-width="2"/><text x="130" y="50" font-family="Segoe UI" font-size="14" text-anchor="middle" fill="#000">Kanal A</text>'),
};
function vendorImages() {
  const img = (key) => el('img', 'ui-icon ui-icon-img', { alt: '', 'aria-hidden': 'true', draggable: 'false', src: VENDOR[key] });
  const line = (key, text, align, pic = key) => el('div', 'param', {}, el('label', 'param-label', {}, img(key), el('span', '', { text: ` ${text}` })),
    el('div', 'param-value', {}, createUiSelect(null, { cls: 'ui-select', value: 'a', attrs: { 'aria-label': text }, options: [{ value: 'a', label: `Bild ${align}`, align, icon: () => img(pic) }, { value: 'b', label: 'ohne Bild' }] }).element));
  return el('section', 'content sg-auto', {}, el('div', 'page', {}, el('div', 'page-body', {},
    line('lampe', 'Beleuchtung', 'Left'), line('jalousie', 'Jalousie', 'Right'), line('heizung', 'Heizung', 'Stretch', 'flaeche'), line('lampe', 'Szene', 'Repeat', 'jalousie'),
    line('taster', 'Farbig und Schwarz', 'Left'), line('code', 'Deckend', 'Left'), line('sonne', 'Lesbar', 'Left'), line('ventil', 'Unterlage', 'Left'),
    el('div', 'param param--picture', {}, el('div', 'param-value', {}, el('img', 'picture', { alt: 'Anschlussbild', src: VENDOR.schema }))))));
}

export const vendorSample = () => sample('Herstellerbilder (nachgezeichnet: transparenter Grund, dunkles Motiv): Symbol vor Beschriftung, in der Klappliste (Left, Right, Stretch, Repeat) und Bild. Dunkel je Bild gemessen (vendor-images.js): umgekehrt (nur Grau), farbig mit Schwarz (Farbe bleibt), deckend und lesbar unverändert, sonst helle Unterlage', frame('', 'width:555px', vendorImages()));
