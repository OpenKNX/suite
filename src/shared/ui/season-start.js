import { createSeasonDecor } from './season-decor.js';
import { ICONS } from './season-icons.js';

export const START_SCENE = Object.freeze({ flakes: 90, size: [1, 3], speed: 28, floorOn: '.start-foot', logo: '.ld-logo', icon: '.start-icon', icons: ICONS });

export function wireSeasonStart({ doc = document, random } = {}) {
  const host = doc.getElementById('ld-splash');
  return host ? createSeasonDecor(host, START_SCENE, { random }) : null;
}
