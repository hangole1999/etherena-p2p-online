import data from './data.js';
import { scripts } from './generated.js';
const num = v => v == null ? 0 : Number(v);
function key(o, k) {
  k = String(k);
  if (o == null) return k;
  if (k in Object(o)) return k;
  for (let p = Object(o); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    const match = Object.getOwnPropertyNames(p).find(x => x.toLowerCase() === k.toLowerCase());
    if (match) return match;
  }
  return k;
}
export const R = {
  get(o, k) {
    if (o == null) return undefined;
    const name = key(o, k);
    // Root variables and root display properties share one AVM1 scope.
    if (o instanceof Movie && o === o.e.root && !(name in o)) return o.e.S[k];
    return o[name];
  },
  call(o, k, a) {
    const f = R.get(o, k);
    return typeof f === 'function' ? f.apply(o, a) : undefined;
  },
  add(a, b) {
    return typeof a === 'string' || typeof b === 'string' ? String(a ?? '') + String(b ?? '') : num(a) + num(b);
  },
  set(o, k, v, op = '=') {
    if (o == null) return v;
    k = key(o, k);
    if (o instanceof Movie && o === o.e.root && !(k in o)) o = o.e.S;
    if (op !== '=') {
      const a = o[k];
      v = op === '+=' ? R.add(a, v) : op === '-=' ? num(a) - num(v) : op === '*=' ? num(a) * num(v) : op === '/=' ? num(a) / num(v) : v;
    }
    o[k] = v;
    return v;
  },
  update(o, k, d, pre) {
    const a = num(R.get(o, k));
    R.set(o, k, a + d);
    return pre ? a + d : a;
  }
};
export class Movie {
  constructor(e, id = 0, name = '', parent = null, depth = 0) {
    this.e = e;
    this.id = id;
    this.name = name;
    this.parent = parent;
    this.depth = depth;
    this.display = new Map();
    this.frame = 1;
    this.playing = true;
    this.x = 0;
    this.y = 0;
    this.sx = 1;
    this.sy = 1;
    this.r0 = 0;
    this.r1 = 0;
    this.alpha = 100;
    this.visible = true;
    this.removed = false;
    this.color = null;
    this.transform = null;
    this.events = [];
    this.ratio = 0;
    this.rotation = 0;
    this.signX = 1;
    this.signY = 1;
    this.build(1, true);
  }
  get symbol() {
    return data.symbols[this.id];
  }
  get _x() {
    return this.x;
  }
  set _x(v) {
    this.x = Math.trunc(num(v) * 20) / 20;
  }
  get _y() {
    return this.y;
  }
  set _y(v) {
    this.y = Math.trunc(num(v) * 20) / 20;
  }
  get _xscale() {
    return (this.rotation ? Math.hypot(this.sx, this.r1) * this.signX : this.sx) * 100;
  }
  set _xscale(v) {
    this.signX = num(v) < 0 ? -1 : 1;
    const r = this.rotation * Math.PI / 180;
    this.sx = Math.cos(r) * num(v) / 100;
    this.r1 = Math.sin(r) * num(v) / 100;
  }
  get _yscale() {
    return (this.rotation ? Math.hypot(this.sy, this.r0) * this.signY : this.sy) * 100;
  }
  set _yscale(v) {
    this.signY = num(v) < 0 ? -1 : 1;
    const r = this.rotation * Math.PI / 180;
    this.sy = Math.cos(r) * num(v) / 100;
    this.r0 = -Math.sin(r) * num(v) / 100;
  }
  get _alpha() {
    return this.alpha;
  }
  set _alpha(v) {
    this.alpha = num(v);
    if (this.transform) this.transform = {
      ...this.transform,
      AA: this.alpha
    };
  }
  get _visible() {
    return this.visible;
  }
  set _visible(v) {
    this.visible = !!v;
  }
  get _currentframe() {
    return this.frame;
  }
  get _totalframes() {
    return this.symbol?.frames?.length ?? 1;
  }
  get _name() {
    return this.name;
  }
  get _parent() {
    return this.parent;
  }
  get _root() {
    return this.e.root;
  }
  get _rotation() {
    return this.rotation;
  }
  set _rotation(v) {
    const x = this._xscale / 100,
      y = this._yscale / 100;
    this.rotation = num(v);
    const r = this.rotation * Math.PI / 180;
    this.sx = Math.cos(r) * x;
    this.r1 = Math.sin(r) * x;
    this.r0 = -Math.sin(r) * y;
    this.sy = Math.cos(r) * y;
  }
  bounds() {
    const s = this.symbol;
    if (s?.type === 'morph') return s.from.bounds.map((x, i) => x + (s.to.bounds[i] - x) * this.ratio / 65535);
    if (s?.type !== 'sprite') return s?.bounds ?? [0, 0, 0, 0];
    let b = null;
    for (const c of this.display.values()) {
      const a = c.bounds();
      const pts = [[a[0], a[2]], [a[1], a[2]], [a[0], a[3]], [a[1], a[3]]].map(([x, y]) => [c.x + x * c.sx + y * c.r0, c.y + x * c.r1 + y * c.sy]);
      for (const [x, y] of pts) b = b ? [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], y), Math.max(b[3], y)] : [x, x, y, y];
    }
    return b ?? s.bounds ?? [0, 0, 0, 0];
  }
  get _width() {
    const b = this.bounds();
    return Math.round((Math.abs((b[1] - b[0]) * this.sx) + Math.abs((b[3] - b[2]) * this.r0)) * 20) / 20;
  }
  set _width(v) {
    const b = this.bounds(),
      w = b[1] - b[0];
    if (w) this._xscale = num(v) / w * 100;
  }
  get _height() {
    const b = this.bounds();
    return Math.round((Math.abs((b[1] - b[0]) * this.r1) + Math.abs((b[3] - b[2]) * this.sy)) * 20) / 20;
  }
  set _height(v) {
    const b = this.bounds(),
      h = b[3] - b[2];
    if (h) this._yscale = num(v) / h * 100;
  }
  apply(p) {
    if (p.ratio != null) this.ratio = p.ratio;
    if (p.events) this.events = p.events;
    if (p.matrix) {
      this.sx = p.matrix.sx;
      this.sy = p.matrix.sy;
      this.r0 = p.matrix.r0;
      this.r1 = p.matrix.r1;
      this.signX = p.matrix.sx < 0 ? -1 : 1;
      this.signY = p.matrix.sx * p.matrix.sy - p.matrix.r0 * p.matrix.r1 < 0 ? -this.signX : this.signX;
      this.rotation = Math.atan2(p.matrix.r1 * this.signX, p.matrix.sx * this.signX) * 180 / Math.PI;
      this.x = p.matrix.tx / 20;
      this.y = p.matrix.ty / 20;
    }
    if (p.color) {
      this.color = p.color;
      this.transform = null;
      this.alpha = (p.color.mult?.[3] ?? 256) * 100 / 256;
    }
  }
  place(p) {
    p = {
      ...p,
      depth: p.depth - 16384
    };
    let c = this.display.get(p.depth);
    if (p.id != null) {
      if (c) this.detach(c);
      c = new Movie(this.e, p.id, p.name ?? '', this, p.depth);
      this.display.set(p.depth, c);
      if (c.name) {
        this[c.name] = c;
        if (this === this.e.root) this.e.S[c.name] = c;
      }
    }
    if (c) {
      c.apply(p);
      if (p.name && !c.name) {
        c.name = p.name;
        this[p.name] = c;
      }
    }
  }
  detach(c) {
    c.removed = true;
    this.display.delete(c.depth);
    if (c.name && this[c.name] === c) delete this[c.name];
    if (this === this.e.root && this.e.S[c.name] === c) delete this.e.S[c.name];
  }
  build(target, initial = false) {
    const frames = this.symbol?.frames;
    if (!frames) return;
    const old = this.frame;
    this.frame = target;
    if (initial || target < old) {
      for (const c of [...this.display.values()]) this.detach(c);
      for (let i = 0; i < target; i++) this.delta(frames[i]);
    } else for (let i = old; i < target; i++) this.delta(frames[i]);
  }
  delta(f) {
    if (!f) return;
    for (const d of f.remove) {
      const c = this.display.get(d - 16384);
      if (c) this.detach(c);
    }
    for (const p of f.place) this.place(p);
  }
  action() {
    const f = this.symbol?.frames?.[this.frame - 1];
    if (f?.script) this.e.run(f.script, this);
    for (const id of f?.sounds ?? []) this.e.audio.push({
      type: 'start',
      name: data.sounds[id]?.name,
      loops: 1
    });
  }
  go(v, play) {
    let f = typeof v === 'string' ? this.symbol?.labels?.[v.toLowerCase()] : v;
    if (!Number.isFinite(f)) return;
    f = Math.max(1, Math.min(this._totalframes, Math.floor(f)));
    this.playing = play;
    this.build(f);
    if (this.e.jumps++ < 100) this.action();
    this.e.jumps--;
  }
  gotoAndPlay(v) {
    this.go(v, true);
  }
  gotoAndStop(v) {
    this.go(v, false);
  }
  stop() {
    this.playing = false;
  }
  play() {
    this.playing = true;
  }
  nextFrame() {
    this.go(Math.min(this.frame + 1, this._totalframes), false);
  }
  prevFrame() {
    this.go(Math.max(1, this.frame - 1), false);
  }
  advance() {
    if (this.removed) return;
    if (this.playing && this._totalframes > 1) {
      let f = this.frame + 1;
      if (f > this._totalframes) f = 1;
      this.build(f);
      this.action();
    }
    for (const c of [...this.display.values()]) c.advance();
    for (const ev of this.events) if (ev.events.includes('enterFrame')) this.e.run(ev.script, this);
  }
  attachMovie(link, name, depth) {
    const c = new Movie(this.e, data.exports[String(link).toLowerCase()] ?? 0, name, this, num(depth));
    const old = this.display.get(num(depth));
    if (old) this.detach(old);
    this.display.set(num(depth), c);
    this[name] = c;
    if (this === this.e.root) this.e.S[name] = c;
    c.action();
    return c;
  }
  createEmptyMovieClip(name, depth) {
    return this.attachMovie('', name, depth);
  }
  duplicateMovieClip(name, depth) {
    if (!this.parent) return;
    const c = this.parent.attachMovie('', name, depth);
    c.id = this.id;
    c.build(this.frame, true);
    Object.assign(c, {
      x: this.x,
      y: this.y,
      sx: this.sx,
      sy: this.sy,
      r0: this.r0,
      r1: this.r1,
      visible: this.visible,
      alpha: this.alpha,
      color: this.color,
      transform: this.transform,
      ratio: this.ratio,
      rotation: this.rotation,
      signX: this.signX,
      signY: this.signY,
      playing: this.playing
    });
    return c;
  }
  removeMovieClip() {
    this.parent?.detach(this);
  }
}
export class Engine {
  /** @param {{stage?:number,fighters?:number[],seed?:number,mode?:string|null,cpu?:boolean,difficulty?:number,modes?:string[],hyper?:boolean,hp?:number[]}} options */
  constructor({
    stage = 0,
    fighters = [0, 0],
    seed = 1,
    mode = null,
    cpu = false,
    difficulty = .15,
    modes = [],
    hyper = false,
    hp = [100, 100]
  } = {}) {
    this.tick = 0;
    this.rng = seed >>> 0 || 1;
    this.audio = [];
    this.inputs = [0, 0];
    this.jumps = 0;
    this.vars = Object.create(null);
    this.S = new Proxy(this.vars, {
      has: (o, k) => String(k).toLowerCase() in o,
      get: (o, k) => typeof k === 'string' ? o[k.toLowerCase()] : o[k],
      set: (o, k, v) => (o[String(k).toLowerCase()] = v, true),
      deleteProperty: (o, k) => delete o[String(k).toLowerCase()]
    });
    this.root = new Movie(this);
    const S = this.S,
      e = this;
    S._root = this.root;
    S.Math = Object.create(Math);
    S.Math.random = () => {
      let x = this.rng;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      this.rng = x >>> 0;
      return this.rng / 4294967296;
    };
    S.Number = Number;
    S.String = String;
    S.Boolean = Boolean;
    S.Object = Object;
    S.Array = Array;
    S.parseInt = parseInt;
    S.isNaN = isNaN;
    S.getTimer = () => this.tick * 1000 / 35;
    S.trace = () => {};
    S.eval = p => String(p).split('.').reduce((o, k) => R.get(o, k), S);
    S.random = n => Math.floor(S.Math.random() * n);
    S.Key = {
      isDown: k => {
        for (let p = 0; p < 2; p++) for (let j = 0; j < 10; j++) if (S[`p${p}KEY_${['LEFT', 'RIGHT', 'JUMP', 'BLOCK', 'ATTACK1', 'ATTACK2', 'ATTACK3', 'ATTACK4', 'ATTACK5', 'ATTACK6'][j]}`] === k && this.inputs[1 - p] & 1 << j) return true;
        return false;
      }
    };
    S.Sound = class {
      constructor(clip) {
        this.slot = clip?.name ?? '';
        this.volume = 100;
      }
      attachSound(n) {
        this.name = n;
      }
      start(offset = 0, loops = 1) {
        e.audio.push({
          type: 'start',
          name: this.name,
          slot: this.slot,
          offset,
          loops,
          volume: this.volume
        });
      }
      stop() {
        e.audio.push({
          type: 'stop',
          slot: this.slot
        });
      }
      setVolume(v) {
        this.volume = v;
        e.audio.push({
          type: 'volume',
          slot: this.slot,
          volume: v
        });
      }
      getVolume() {
        return this.volume;
      }
    };
    S.Color = class {
      constructor(clip) {
        this.clip = typeof clip === 'string' ? S.eval(clip) : clip;
      }
      setTransform(v) {
        if (this.clip) {
          this.clip.transform = v ? {
            ...v
          } : null;
          this.clip.alpha = v?.AA ?? 100;
        }
      }
      getTransform() {
        if (!this.clip) return undefined;
        const c = this.clip;
        return {
          RA: (c.color?.mult?.[0] ?? 256) * 100 / 256,
          GA: (c.color?.mult?.[1] ?? 256) * 100 / 256,
          BA: (c.color?.mult?.[2] ?? 256) * 100 / 256,
          RB: c.color?.add?.[0] ?? 0,
          GB: c.color?.add?.[1] ?? 0,
          BB: c.color?.add?.[2] ?? 0,
          AB: c.color?.add?.[3] ?? 0,
          ...c.transform,
          AA: c.alpha
        };
      }
      setRGB(v) {
        if (this.clip) this.clip.transform = {
          RA: 0,
          GA: 0,
          BA: 0,
          RB: v >> 16 & 255,
          GB: v >> 8 & 255,
          BB: v & 255,
          AA: this.clip.alpha,
          AB: 0
        };
      }
    };
    for (const p of data.roots) this.root.place(p);
    this.run('root/frame_765');
    this.run('root/frame_767');
    for (const c of [...this.root.display.values()]) if (c.depth < 0) this.root.detach(c);
    for (const p of data.gameRoots) this.root.place(p);
    this.run('root/frame_767');
    S.lvl = stage + 1;
    S.p1chars = fighters[0] ? 'fawn1' : 'arayh1';
    S.p0chars = fighters[1] ? 'fawn1' : 'arayh1';
    S.returnto = 'versus';
    S.createSprites();
    S.p1a._xscale = -100;
    for (const p of [0, 1]) {
      S[`p${p}a`]._visible = true;
      S[`p${p}a`].gotoAndPlay('idle');
    }
    S.hyper = hyper;
    for (const m of [...modes, ...(mode ? [mode] : [])]) S[m + 'mode'] = true;
    S.p1hp = 460 * hp[0] / 100;
    S.p0hp = 460 * hp[1] / 100;
    this.audio = [];
    this.run('root/frame_863');
    S.gameover = 0;
    S.p0ai = cpu;
    S.p0diff = difficulty;
    S.p0elite = difficulty === 3;
  }
  run(name, C = this.root) {
    scripts[name]?.(this.S, C, R);
  }
  step(inputs) {
    this.inputs = inputs;
    if (this.tick) for (const c of [...this.root.display.values()]) c.advance();
    this.tick++;
    this.run('root/frame_864');
    return this;
  }
  trace() {
    const S = this.S,
      a = [this.tick, this.inputs.flatMap(v => Array.from({
        length: 10
      }, (_, j) => v >> j & 1)).join('')];
    for (const p of [0, 1]) {
      const c = S[`p${p}a`],
        b = S[`p${p}ball`];
      a.push(c?._x, c?._y, c?._xscale, c?._currentframe, ...['state', 'jump', 'hp', 'sh', 'invinc', 'combo', 'dmg'].map(k => S[`p${p}${k}`]), b?._x, b?._y, b?._currentframe);
    }
    a.push(S.gameover, S.count, S.dmgc);
    return a.map(v => v == null ? '' : typeof v === 'number' ? Number(v.toPrecision(15)) : v).join('|');
  }
}
export { data };
// Stable complete compatibility-layer state: globals, aliases, display lists and RNG.
Engine.prototype.snapshot = function () {
  const seen = new Map();
  const movies = [];
  const visit = m => {
    if (seen.has(m)) return seen.get(m);
    const id = movies.length;
    seen.set(m, id);
    movies.push(null);
    movies[id] = {
      id: m.id,
      name: m.name,
      depth: m.depth,
      frame: m.frame,
      playing: m.playing,
      x: m.x,
      y: m.y,
      sx: m.sx,
      sy: m.sy,
      r0: m.r0,
      r1: m.r1,
      alpha: m.alpha,
      visible: m.visible,
      removed: m.removed,
      color: m.color,
      ratio: m.ratio,
      rotation: m.rotation,
      signX: m.signX,
      signY: m.signY,
      transform: m.transform,
      children: [...m.display.values()].sort((a, b) => a.depth - b.depth).map(visit)
    };
    return id;
  };
  visit(this.root);
  const value = v => v instanceof Movie ? {
    movie: visit(v)
  } : typeof v === 'function' ? undefined : v && typeof v === 'object' ? Array.isArray(v) ? v.map(value) : Object.fromEntries(Object.keys(v).sort().flatMap(k => {
    const a = value(v[k]);
    return a === undefined ? [] : [[k, a]];
  })) : v;
  const globals = Object.fromEntries(Object.keys(this.vars).sort().filter(k => !['math', 'key', '_root'].includes(k)).flatMap(k => {
    const v = value(this.vars[k]);
    return v === undefined ? [] : [[k, v]];
  }));
  return {
    tick: this.tick,
    rng: this.rng,
    inputs: this.inputs,
    globals,
    movies
  };
};
