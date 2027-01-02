export const SLICE_MS = 15;

export async function inSlices(gen, sliceMs = SLICE_MS) {
  let t = performance.now();
  for (let r = gen.next(); ; r = gen.next()) {
    if (r.done) return r.value;
    if (performance.now() - t < sliceMs) continue;
    await new Promise((resolve) => { setImmediate(resolve); });
    t = performance.now();
  }
}

export function atOnce(gen) {
  for (;;) { const r = gen.next(); if (r.done) return r.value; }
}

export const every = (n) => { let i = 0; return () => ++i % n === 0; };
