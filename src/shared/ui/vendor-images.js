import { classifyTone, invertGrey, DARK_SURFACE } from './image-tone.js';

export const VENDOR_IMAGES = 'img.ui-icon-img, img.picture, img.project-adv-attach-icon, .catalog-device-image > img, .maker-icon-file, .ui-sel-pic--repeat';
const SYMBOLS = 'img.ui-icon-img, img.project-adv-attach-icon, .maker-icon-file, .ui-sel-pic--repeat';
const INVERTED = 'data:image/png;tone=invert;base64,';
const SAMPLE = 256;
const CACHE_ENTRIES = 500;
const CACHE_CHARS = 16e6;
const FAILED = { tone: 'plate', light: true };

async function loadImage(doc, src) {
  const img = doc.createElement('img');
  img.src = src;
  await img.decode();
  return img;
}

function pixels(doc, img, width, height) {
  const canvas = doc.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, width, height);
  return { canvas, g, image: g.getImageData(0, 0, width, height) };
}

function surface(doc) {
  const hex = doc.defaultView.getComputedStyle(doc.documentElement).getPropertyValue('--color-surface').trim().match(/^#([0-9a-f]{6})$/i)?.[1];
  return hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : DARK_SURFACE;
}

export async function measureImage(doc, src, options) {
  const img = await loadImage(doc, src);
  const { naturalWidth: w, naturalHeight: h } = img;
  const f = Math.min(1, SAMPLE / Math.max(w, h));
  const result = classifyTone(pixels(doc, img, Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f))).image.data, surface(doc), options);
  if (result.tone !== 'invert') return result;
  const full = pixels(doc, img, w, h);
  invertGrey(full.image.data);
  full.g.putImageData(full.image, 0, 0);
  const url = full.canvas.toDataURL('image/png').replace('data:image/png;base64,', INVERTED);
  await loadImage(doc, url);
  return { ...result, url };
}

const cssUrl = (src) => `url("${src.replace(/["\\]/g, '\\$&')}")`;
const backgroundOf = (node) => node.style.backgroundImage.match(/^url\("(.*)"\)$/s)?.[1].replace(/\\(.)/g, '$1') ?? null;

export function createVendorImages({ doc = document, measure = (src, options) => measureImage(doc, src, options) } = {}) {
  const win = doc.defaultView;
  const cache = new Map();
  let chars = 0;
  let watching = false;
  let alive = true;
  const dark = () => doc.documentElement.dataset.theme === 'dark';

  function trim() {
    for (const [key, entry] of cache) {
      if (cache.size <= CACHE_ENTRIES && chars <= CACHE_CHARS) break;
      cache.delete(key); chars -= entry.size;
    }
  }

  function lookup(src, symbol) {
    const key = `${symbol ? 's' : 'p'} ${src}`;
    let entry = cache.get(key);
    if (entry) { cache.delete(key); cache.set(key, entry); return entry; }
    entry = { result: null, size: 0, promise: null };
    cache.set(key, entry);
    entry.promise = Promise.resolve().then(() => measure(src, { symbol })).catch(() => FAILED).then((result) => {
      entry.result = result;
      entry.size = result.url?.length ?? 0;
      if (cache.get(key) === entry) { chars += entry.size; trim(); }
      return result;
    });
    trim();
    return entry;
  }

  function sourceOf(node) {
    if (node.tagName === 'IMG') return node.getAttribute('src');
    const shown = backgroundOf(node);
    return shown?.startsWith(INVERTED) ? node.getAttribute('data-tone-src') : shown;
  }

  function reset(node) {
    if (!node.hasAttribute('data-tone')) return;
    const src = sourceOf(node);
    if (node.tagName === 'IMG') node.removeAttribute('srcset');
    else if (src && backgroundOf(node) !== src) node.style.backgroundImage = cssUrl(src);
    for (const a of ['data-tone', 'data-tone-light', 'data-tone-src']) node.removeAttribute(a);
  }

  function show(node, src, { tone, light = false, url = null }) {
    if (node.tagName === 'IMG') {
      if (!url) node.removeAttribute('srcset');
      else if (node.getAttribute('srcset') !== url) node.setAttribute('srcset', url);
    } else if (backgroundOf(node) !== (url ?? src)) node.style.backgroundImage = cssUrl(url ?? src);
    node.setAttribute('data-tone', tone);
    node.setAttribute('data-tone-src', src);
    node.toggleAttribute('data-tone-light', !!light);
  }

  function handle(node) {
    if (!dark()) { reset(node); return; }
    const src = sourceOf(node);
    if (!src) { reset(node); return; }
    const entry = lookup(src, node.matches(SYMBOLS));
    if (entry.result) { show(node, src, entry.result); return; }
    if (node.getAttribute('data-tone') === 'wait' && node.getAttribute('data-tone-src') === src) return;
    show(node, src, { tone: 'wait' });
    entry.promise.then((result) => { if (alive && dark() && sourceOf(node) === src) show(node, src, result); });
  }

  const each = (root, selector, fn) => {
    if (root.matches?.(selector)) fn(root);
    for (const node of root.querySelectorAll(selector)) fn(node);
  };

  const content = new win.MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') { if (r.target.matches(VENDOR_IMAGES)) handle(r.target); continue; }
      for (const n of r.addedNodes) if (n.nodeType === 1) each(n, dark() ? VENDOR_IMAGES : '[data-tone]', handle);
    }
  });

  function apply() {
    if (dark()) {
      if (!watching) { content.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style'] }); watching = true; }
      each(doc.documentElement, VENDOR_IMAGES, handle);
    } else each(doc.documentElement, '[data-tone]', reset);
  }

  const theme = new win.MutationObserver(apply);
  theme.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (dark()) apply();

  return {
    destroy() {
      alive = false;
      theme.disconnect(); content.disconnect();
      each(doc.documentElement, '[data-tone]', reset);
      cache.clear(); chars = 0;
    },
  };
}
