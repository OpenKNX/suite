
export const DARK_SURFACE = [40, 44, 46];
const OPAQUE_ALPHA = 127;
const MIN_PIXELS = 20;
const MIN_TRANSPARENT = 0.02;
const MAX_UNREADABLE = 0.15;
const MAX_REST = 0.05;
const MIN_CONTRAST = 3;
const MIN_COLOUR_CONTRAST = 2;
const GREY_SYMBOL = 0.98;
const TRANSLUCENT_ALPHA = 200;
const GREY_SPREAD = 40;
const LIGHT_LUMINANCE = 0.18;

const LINEAR = Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);
const luminance = (r, g, b) => 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

export function invertGrey(data) {
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    if (max - min > GREY_SPREAD) continue;
    const shift = 255 - max - min;
    data[i] += shift; data[i + 1] += shift; data[i + 2] += shift;
  }
  return data;
}

export function classifyTone(data, bg = DARK_SURFACE, { symbol = false } = {}) {
  const back = luminance(...bg);
  const total = data.length / 4;
  let n = 0, lumSum = 0, grey = 0, lowGrey = 0, lowGreyInverted = 0, translucent = 0, lowColour = 0, lowColourSeen = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha <= OPAQUE_ALPHA) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const lum = luminance(r, g, b);
    n++; lumSum += lum;
    if (max - min > GREY_SPREAD) {
      if (alpha < TRANSLUCENT_ALPHA) translucent++;
      if (contrast(lum, back) < MIN_COLOUR_CONTRAST) lowColour++;
      const seen = (c, k) => Math.round((c * alpha + bg[k] * (255 - alpha)) / 255);
      if (contrast(luminance(seen(r, 0), seen(g, 1), seen(b, 2)), back) < MIN_COLOUR_CONTRAST) lowColourSeen++;
      continue;
    }
    grey++;
    if (contrast(lum, back) < MIN_CONTRAST) lowGrey++;
    const shift = 255 - max - min;
    if (contrast(luminance(r + shift, g + shift, b + shift), back) < MIN_CONTRAST) lowGreyInverted++;
  }
  if (n < MIN_PIXELS) return { tone: 'none', light: false };
  if (1 - n / total < MIN_TRANSPARENT) return { tone: 'opaque', light: lumSum / n > LIGHT_LUMINANCE };
  const colour = translucent > (n - grey) / 2 ? lowColourSeen : lowColour;
  if ((lowGrey + colour) / n < MAX_UNREADABLE) return { tone: 'readable', light: false };
  if ((symbol && grey / n >= GREY_SYMBOL) || (lowGreyInverted / n < MAX_REST && colour / n < MAX_REST)) return { tone: 'invert', light: false };
  return { tone: 'plate', light: true };
}
