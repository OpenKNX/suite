import { GREEN, STUFEN } from '../../shared/desktop-kit/werkzeug-zeichen.mjs';

const LOGO_BOX = 32;

export function logoInner(svgText, color = '#fff') {
  const m = /<svg\b[^>]*>([\s\S]*)<\/svg>/.exec(String(svgText));
  if (!m) throw new Error('Logo: kein svg-Element');
  return m[1].replace(/<!--[\s\S]*?-->/g, '').replace(/(fill|stroke)="(?!none)[^"]*"/g, `$1="${color}"`).trim();
}

export const suiteStufeSvg = (T, logoText) => kachel(STUFEN, T, logoText);

function kachel(stufen, T, logoText) {
  const st = stufen.find((x) => x.T === T);
  if (!st) throw new Error(`Unbekannte Stufe ${T}`);
  const scale = st.S / LOGO_BOX;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${T}" height="${T}" viewBox="0 0 ${T} ${T}" fill="none">
<rect width="${T}" height="${T}" rx="${st.rx}" fill="${GREEN}"/>
<g transform="translate(${st.v} ${st.v}) scale(${scale})">
${logoInner(logoText)}
</g>
</svg>
`;
}

export const TRAY_STUFEN = Object.freeze([...STUFEN.filter((x) => x.T <= 32), { T: 20, S: 16, v: 2, rx: 3 }].sort((a, b) => a.T - b.T));

export const trayStufeSvg = (T, logoText) => kachel(TRAY_STUFEN, T, logoText);

export function trayTemplateSvg(S, logoText) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${LOGO_BOX} ${LOGO_BOX}" fill="none">
${logoInner(logoText, '#000')}
</svg>
`;
}
