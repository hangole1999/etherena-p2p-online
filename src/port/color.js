// SWF channel transforms: output = input * multiplier + offset.
export const IDENTITY = Object.freeze({
  mult: [1, 1, 1, 1],
  add: [0, 0, 0, 0]
});
export function composeColor(parent = IDENTITY, child = IDENTITY) {
  return {
    mult: child.mult.map((v, i) => parent.mult[i] * v),
    add: child.add.map((v, i) => parent.mult[i] * v + parent.add[i])
  };
}
export function movieColor(movie) {
  const t = movie.transform;
  const c = t ? {
    mult: ['RA', 'GA', 'BA', 'AA'].map(k => (t[k] ?? 100) / 100),
    add: ['RB', 'GB', 'BB', 'AB'].map(k => t[k] ?? 0)
  } : {
    mult: [0, 1, 2, 3].map(i => (movie.color?.mult?.[i] ?? 256) / 256),
    add: [0, 1, 2, 3].map(i => movie.color?.add?.[i] ?? 0)
  };
  c.mult[3] = movie.alpha / 100;
  return c;
}
export function colorChannels(rgba, t = IDENTITY) {
  return rgba.map((v, i) => Math.max(0, Math.min(255, v * t.mult[i] + t.add[i])));
}
export function paintColor(css, t = IDENTITY) {
  if (css[0] === '#') {
    const h = css.slice(1);
    const n = parseInt(h.length === 3 ? [...h].map(c => c + c).join('') : h, 16);
    css = `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},1)`;
  }
  const m = css.match(/^rgba?\(([^)]+)\)$/);
  if (!m) return css;
  const a = m[1].split(',').map(Number);
  const [r, g, b, alpha] = colorChannels([a[0], a[1], a[2], (a[3] ?? 1) * 255], t);
  return `rgba(${r},${g},${b},${alpha / 255})`;
}
export function identityColor(t) {
  return t.mult.every(v => v === 1) && t.add.every(v => v === 0);
}
