import { STUFEN } from '../../shared/desktop-kit/werkzeug-zeichen.mjs';
import { kachelSvg, logoInner, suiteStufeSvg } from '../../shared/desktop-kit/suite-zeichen.mjs';

export { logoInner, suiteStufeSvg };

const LOGO_BOX = 32;

export const TRAY_STUFEN = Object.freeze([...STUFEN.filter((x) => x.T <= 32), { T: 20, S: 16, v: 2, rx: 3 }].sort((a, b) => a.T - b.T));

export const trayStufeSvg = (T, logoText) => kachelSvg(TRAY_STUFEN, T, logoText);

export function trayTemplateSvg(S, logoText) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${LOGO_BOX} ${LOGO_BOX}" fill="none">
${logoInner(logoText, '#000')}
</svg>
`;
}
