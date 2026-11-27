import {englishCopy} from './i18n.ts';
import {authoredLines} from './locales/canvas-text.ts';
import { embeddedLines } from './port/text.js';
import type { Game } from './sim.ts';
import { IDENTITY, composeColor, movieColor, paintColor, identityColor } from './port/color.js';
import { data, Movie } from './port/runtime.js';
const images = new Map<number, HTMLImageElement>(),
  paths = new Map<string, Path2D>();
for (const [id, s] of Object.entries(data.symbols as Record<string, any>)) {
  if (s.type === 'bitmap') {
    const i = new Image();
    i.src = '/original/' + s.file;
    images.set(Number(id), i);
  }
}
const path = (s: string) => {
  let p = paths.get(s);
  if (!p) {
    p = new Path2D(s);
    if (paths.size >= 2048) paths.delete(paths.keys().next().value!);
    paths.set(s, p);
  }
  return p;
};
const coloredImages = new Map<string, HTMLCanvasElement>();
function bitmap(id: number, t: any): CanvasImageSource | null {
  const im = images.get(id);
  if (!im?.complete || !im.naturalWidth) return null;
  if (identityColor(t)) return im;
  const key = id + ':' + t.mult.join(',') + ':' + t.add.join(',');
  let out = coloredImages.get(key);
  if (out) return out;
  out = document.createElement('canvas');
  out.width = im.naturalWidth;
  out.height = im.naturalHeight;
  const ctx = out.getContext('2d', {
    willReadFrequently: true
  })!;
  ctx.drawImage(im, 0, 0);
  const pixels = ctx.getImageData(0, 0, out.width, out.height);
  for (let i = 0; i < pixels.data.length; i += 4) for (let channel = 0; channel < 4; channel++) pixels.data[i + channel] = pixels.data[i + channel] * t.mult[channel] + t.add[channel];
  ctx.putImageData(pixels, 0, 0);
  if (coloredImages.size >= 8) coloredImages.delete(coloredImages.keys().next().value!);
  coloredImages.set(key, out);
  return out;
}
function fill(c: CanvasRenderingContext2D, f: any, t: any): string | CanvasGradient | CanvasPattern | null {
  if (typeof f === 'string') return paintColor(f, t);
  if (f.gradient) {
    const m = f.matrix;
    const linear = f.gradient === 16;
    c.save();
    c.transform(m.sx, m.r1, m.r0, m.sy, m.tx / 20, m.ty / 20);
    const g = linear ? c.createLinearGradient(-819.2, 0, 819.2, 0) : c.createRadialGradient(0, 0, 0, 0, 0, 819.2);
    for (const [at, color] of f.stops) g.addColorStop(at / 255, paintColor(color, t));
    c.restore();
    return g;
  }
  if (f.bitmap) {
    const image = bitmap(f.bitmap, t);
    if (image) {
      const p = c.createPattern(image, 'repeat');
      if (p) {
        const m = f.matrix;
        p.setTransform(new DOMMatrix([m.sx / 20, m.r1 / 20, m.r0 / 20, m.sy / 20, m.tx / 20, m.ty / 20]));
      }
      return p;
    }
  }
  return null;
}
const numeric = /-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi;
function interpolate(a: any, b: any, t: number): any {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (typeof a === 'string' && typeof b === 'string') {
    const values = b.match(numeric)?.map(Number) ?? [];
    let i = 0;
    return a.replace(numeric, n => String(Number(n) + (values[i++] - Number(n)) * t));
  }
  if (Array.isArray(a)) return a.map((v, i) => interpolate(v, b?.[i] ?? v, t));
  if (a && typeof a === 'object') return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, interpolate(v, b?.[k] ?? v, t)]));
  return a;
}
const morphs = new Map<string, any>();
function morph(m: Movie, s: any) {
  const key = m.id + ':' + m.ratio;
  let v = morphs.get(key);
  if (!v) {
    v = interpolate(s.from, s.to, m.ratio / 65535);
    if (morphs.size >= 256) morphs.clear();
    morphs.set(key, v);
  }
  return {
    ...v,
    type: 'shape'
  };
}
function draw(c: CanvasRenderingContext2D, m: Movie, inherited: any = IDENTITY) {
  if (!m.visible || m.removed) return;
  c.save();
  c.transform(m.sx, m.r1, m.r0, m.sy, m.x, m.y);
  const t = composeColor(inherited, movieColor(m));
  if (t.mult[3] === 0 && t.add[3] <= 0) {
    c.restore();
    return;
  }
  let s: any = m.symbol;
  if (s?.type === 'morph') s = morph(m, s);
  if (s?.type === 'sprite' || m === m.e.root) {
    for (const child of [...m.display.values()].sort((a, b) => a.depth - b.depth)) draw(c, child, t);
  } else if (s?.type === 'bitmap') {
    const im = bitmap(m.id, t);
    if (im) c.drawImage(im, 0, 0);
  } else if (s?.type === 'editText') {
    const value = m.e.S.eval(s.variable) ?? s.text;
    const raw = String(value ?? '');
    const text = englishCopy(raw);
    const font = (data.fontMeta as any)[s.font];
    c.fillStyle = paintColor(s.color, t);
    const lines = text===raw ? embeddedLines(s, font, text) : null;
    const bx = s.bounds;
    c.beginPath();
    c.rect(bx[0], bx[2], bx[1] - bx[0], bx[3] - bx[2]);
    c.clip();
    if (lines) {
      for (const line of lines) for (const glyph of line.glyphs) {
        c.save();
        c.translate(line.x + glyph.x, line.y);
        c.scale(line.scale, line.scale);
        for (const [, p] of (data.fonts as any)[s.font]?.[glyph.index] ?? []) c.fill(path(p), 'evenodd');
        c.restore();
      }
    } else {
      c.font = `${font?.bold ? 'bold ' : ''}${s.height}px ${font?.name?.includes('Arial Black') ? 'Arial Black' : 'Arial'},sans-serif`;
      c.textAlign = s.align === 1 ? 'right' : s.align === 2 ? 'center' : 'left';
      const x = s.align === 1 ? bx[1] - 2 : s.align === 2 ? (bx[0] + bx[1]) / 2 : bx[0] + 2;
      if(text===raw)c.fillText(text,x,bx[2]+2+s.height);else c.fillText(text,x,bx[2]+2+s.height,Math.max(1,bx[1]-bx[0]-4));
    }
  } else if (s?.type === 'text') {
    const mx = s.matrix;
    c.transform(mx.sx, mx.r1, mx.r0, mx.sy, mx.tx / 20, mx.ty / 20);
    for (const line of authoredLines(s,data.fontMeta as any)) {
     if(line.text!==line.source){const g=line.glyphs[0];c.fillStyle=paintColor(g.color,t);c.font=`bold ${g.height/20}px system-ui,sans-serif`;c.textAlign='left';c.fillText(line.text,Math.min(...line.glyphs.map(g=>g.x)),line.y,Math.max(1,s.bounds[1]-s.bounds[0]));continue;}
     for (const g of line.glyphs) {
      c.save();
      c.translate(g.x, g.y);
      c.scale(g.height / 1024, g.height / 1024);
      c.fillStyle = paintColor(g.color, t);
      for (const [, p] of (data.fonts as any)[g.font]?.[g.glyph] ?? []) c.fill(path(p), 'evenodd');
      c.restore();
    }
    }
  } else if (s?.type === 'shape') {
    for (const [f, p] of s.fills) {
      const style = fill(c, f, t);
      if (style) {
        c.fillStyle = style;
        c.fill(path(p), 'evenodd');
      }
    }
    for (const [[width, color], p] of s.lines) {
      c.strokeStyle = paintColor(color, t);
      c.lineWidth = width || .05;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.stroke(path(p));
    }
  }
  c.restore();
}
export function render(c: CanvasRenderingContext2D, g: Game, paused = false) {
  c.setTransform(c.canvas.width / 800, 0, 0, c.canvas.height / 500, 0, 0);
  c.clearRect(0, 0, 800, 500);
  c.fillStyle = '#000';
  c.fillRect(0, 0, 800, 500);
  draw(c, g.engine.root);
  c.save();
  c.textAlign = 'center';
  c.fillStyle = 'white';
  c.font = 'bold 12px system-ui';
  if (paused) {
    c.fillStyle = '#0009';
    c.fillRect(0, 55, 800, 445);
    c.fillStyle = 'white';
    c.font = 'bold 32px system-ui';
    c.fillText(englishCopy('PAUSED'), 400, 240);
  }
  c.restore();
}

/** Reuse original menu/portrait vectors without executing their frame scripts. */
export function renderMenuArt(c: CanvasRenderingContext2D, id: number) {
  const movie = new Movie({ S: { eval: () => undefined } }, id);
  const [x0, x1, y0, y1] = movie.bounds();
  const scale = Math.min(c.canvas.width / Math.max(1, x1 - x0), c.canvas.height / Math.max(1, y1 - y0));
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.setTransform(scale, 0, 0, scale, (c.canvas.width - (x1 - x0) * scale) / 2 - x0 * scale, (c.canvas.height - (y1 - y0) * scale) / 2 - y0 * scale);
  draw(c, movie);
}

/** Explicit offline review helper; normal gameplay loading/performance stays unchanged. */
export async function prepareOriginalArt() {
  await Promise.all([...images.values()].map(image=>image.decode()));
  if([...images.values()].some(image=>!image.naturalWidth))throw new Error('Original art unavailable');
}
