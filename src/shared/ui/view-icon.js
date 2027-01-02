import { el } from './dom.js';
import { GLYPHS, SUITE_GLYPH, rxFlaeche } from '../core/tool-glyphs.js';

const SVG = 'http://www.w3.org/2000/svg';
const FIELD = 16;
const SIZES = { editor: 14, virtual: 14, devices: 16 };

const node = (tag, attrs) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
function glyph(tool) {
  const size = SIZES[tool] ?? FIELD;
  const { linien, flaechen } = tool === 'suite' ? { linien: SUITE_GLYPH, flaechen: [] } : GLYPHS[tool](size);
  const g = node('g', { transform: `translate(${(FIELD - size) / 2} ${(FIELD - size) / 2})` });
  const rect = ([x, y, width, height], rx) => g.append(node('rect', { x, y, width, height, rx }));
  linien.forEach((r) => rect(r, 0));
  flaechen.forEach((r) => rect(r, rxFlaeche(r)));
  const svg = node('svg', { viewBox: `0 0 ${FIELD} ${FIELD}`, fill: 'currentColor', 'aria-hidden': 'true', focusable: 'false' });
  svg.append(g);
  return svg;
}

export function viewIcon(icon, cls = '', attrs = {}) {
  const tool = icon.startsWith('tool:') ? icon.slice(5) : null;
  const span = el('span', `${cls} mdi ${tool ? 'tool-glyph' : `mdi-${icon}`}`.trim(), attrs);
  if (tool) span.append(glyph(tool));
  return span;
}
