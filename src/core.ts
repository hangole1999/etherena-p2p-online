/** Transport-independent foundation, not an implemented game or network authority. */
export type Input = Readonly<{ tick: number; slot: number; buttons: number }>;
export type Profile = Readonly<{ id: string; version: number; tickHz: number; slots: number; mask: number }>;

function uint(value: number, max: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new RangeError('invalid unsigned integer');
}

export function validateProfile(p: Profile): void {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(p.id)) throw new TypeError('invalid profile id');
  uint(p.version, 65535); uint(p.tickHz, 240); uint(p.slots, 4); uint(p.mask, 65535);
  if (!p.version || !p.tickHz || !p.slots || !p.mask) throw new RangeError('empty profile');
}

function validateInput(input: Input, p: Profile): void {
  validateProfile(p);
  uint(input.tick, 0xffffffff); uint(input.slot, p.slots - 1); uint(input.buttons, 65535);
  if ((input.buttons & p.mask) !== input.buttons) throw new RangeError('unsupported action bits');
}

// v1 wire format: protocol u8, slot u8, tick u32 LE, buttons u16 LE.
// Session identity/profile agreement must be authenticated by the future transport.
export function encode(input: Input, p: Profile): Uint8Array {
  validateInput(input, p);
  const bytes = new Uint8Array(8), view = new DataView(bytes.buffer);
  view.setUint8(0, 1); view.setUint8(1, input.slot);
  view.setUint32(2, input.tick, true); view.setUint16(6, input.buttons, true);
  return bytes;
}

export function decode(bytes: Uint8Array, p: Profile): Input {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== 8) throw new RangeError('packet length');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(0) !== 1) throw new RangeError('protocol version');
  const result = { slot: view.getUint8(1), tick: view.getUint32(2, true), buttons: view.getUint16(6, true) };
  validateInput(result, p);
  return Object.freeze(result);
}

export class InputBuffer {
  readonly profile: Profile;
  readonly horizon: number;
  private next = 0;
  private rows = new Map<number, Map<number, number>>();
  constructor(profile: Profile, horizon = 256) {
    validateProfile(profile); uint(horizon, 4096);
    this.profile = Object.freeze({ ...profile }); this.horizon = horizon;
  }
  get tick(): number { return this.next; }
  accept(input: Input): void {
    validateInput(input, this.profile);
    if (input.tick < this.next || input.tick > this.next + this.horizon) throw new RangeError('input outside window');
    const row = this.rows.get(input.tick) ?? new Map<number, number>();
    const previous = row.get(input.slot);
    if (previous !== undefined && previous !== input.buttons) throw new Error('conflicting duplicate input');
    row.set(input.slot, input.buttons); this.rows.set(input.tick, row);
  }
  take(): readonly number[] | null {
    const row = this.rows.get(this.next);
    if (!row || row.size !== this.profile.slots) return null;
    const ordered = Array.from({ length: this.profile.slots }, (_, slot) => row.get(slot)!);
    this.rows.delete(this.next++);
    return Object.freeze(ordered);
  }
}

/** Integer-microsecond scheduling; catch-up cap retains rather than drops backlog. */
export class TickClock {
  private credit = 0;
  readonly hz: number;
  constructor(hz: number) { uint(hz, 240); if (!hz) throw new RangeError('zero Hz'); this.hz = hz; }
  advance(elapsedUs: number, cap = 8): number {
    uint(elapsedUs, 5_000_000); uint(cap, 1024);
    const credit = this.credit + elapsedUs * this.hz;
    if (!Number.isSafeInteger(credit)) throw new RangeError('clock overflow');
    const steps = Math.min(cap, Math.floor(credit / 1_000_000));
    this.credit = credit - steps * 1_000_000;
    return steps;
  }
}

export function canonical(value: unknown): string {
  const ancestors = new Set<object>();
  const visit = (v: unknown): string => {
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
    if (typeof v === 'number' && Number.isFinite(v)) return JSON.stringify(v);
    if (typeof v !== 'object' || ancestors.has(v)) throw new TypeError('non-JSON/cyclic state');
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)
      throw new TypeError('state must use plain objects');
    ancestors.add(v);
    let result: string;
    if (Array.isArray(v)) {
      // Sparse arrays are forbidden; holes must never silently turn into null.
      for (let i = 0; i < v.length; i++) if (!Object.hasOwn(v, i)) throw new TypeError('sparse state');
      result = '[' + v.map(visit).join(',') + ']';
    } else {
      if (Object.getOwnPropertySymbols(v).length) throw new TypeError('symbol state');
      result = '{' + Object.keys(v).sort().map(key => JSON.stringify(key) + ':' + visit((v as Record<string, unknown>)[key])).join(',') + '}';
    }
    ancestors.delete(v);
    return result;
  };
  return visit(value);
}

export async function digest(value: unknown): Promise<string> {
  const data = new TextEncoder().encode(canonical(value));
  const hash = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join('');
}

export type Replay = Readonly<{ protocol: 1; profile: Profile; seed: number; frames: readonly (readonly number[])[] }>;
export function validateReplay(value: unknown, expected: Profile, maxTicks = 1_000_000): asserts value is Replay {
  validateProfile(expected); uint(maxTicks, 1_000_000);
  if (!value || typeof value !== 'object') throw new TypeError('replay object required');
  const r = value as Replay;
  if (r.protocol !== 1 || !r.profile || canonical(r.profile) !== canonical(expected)) throw new Error('replay profile mismatch');
  uint(r.seed, 0xffffffff);
  if (!Array.isArray(r.frames) || !r.frames.length || r.frames.length > maxTicks) throw new RangeError('replay length');
  for (const [tick, row] of r.frames.entries()) {
    if (!Array.isArray(row) || row.length !== expected.slots) throw new RangeError('replay slots');
    for (let slot = 0; slot < row.length; slot++) validateInput({ tick, slot, buttons: row[slot] }, expected);
  }
}
