import { shownSeason, watchSeasonChoice, watchSeasonDay } from '../platform/season-choice.js';
import { mountSeasonLayers } from './season-layers.js';
import { shuffled } from './season-draw.js';

export const TITLE_SCENE = Object.freeze({ flakes: 60, size: [.8, 1.8], speed: 11, logo: '.shell-logo-box', small: true, stack: true });

export function createSeasonDecor(host, scene, { now = () => new Date(), random = Math.random } = {}) {
  const win = host.ownerDocument.defaultView, ac = new AbortController(), order = shuffled(6, random);
  let shown = null, layers = null;
  function update() {
    if (ac.signal.aborted) return;
    const season = shownSeason(now(), win);
    if (season === shown) return;
    layers?.destroy();
    shown = season;
    layers = season ? mountSeasonLayers(host, season, { ...scene, order }) : null;
  }
  watchSeasonChoice(update, { signal: ac.signal, win });
  watchSeasonDay(update, { signal: ac.signal, win });
  update();
  return {
    update,
    destroy() { ac.abort(); layers?.destroy(); layers = null; shown = null; },
  };
}

export function wireSeasonTitle(about, { doc = document } = {}) {
  const host = about?.suite === true ? doc.querySelector('.shell-title') : null;
  return host ? createSeasonDecor(host, TITLE_SCENE) : null;
}
