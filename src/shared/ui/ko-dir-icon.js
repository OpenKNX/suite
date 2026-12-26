import { el } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ARROW_IN = 'M22 8.5 16 3v3h-6v5h6v3z';
const ARROW_OUT = 'M8 10v3h6v5H8v3l-6-5.5z';

export function koDirIcon(dir, cls = '', attrs = {}) {
  if (!dir) return el('span', `mdi mdi-swap-horizontal-bold ${cls}`.trim(), attrs);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [d, on] of [[ARROW_IN, dir === 'in' || dir === 'both'], [ARROW_OUT, dir === 'out' || dir === 'both']]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', on ? 'is-on' : 'is-off');
    svg.append(path);
  }
  const span = el('span', `mdi ko-dir ${cls}`.trim(), { ...attrs, 'data-dir': dir });
  span.append(svg);
  return span;
}
