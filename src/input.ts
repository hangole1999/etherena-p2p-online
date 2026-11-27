/** Keep a short press until one simulation/input submission sees it. Sources stay independent. */
export class Buttons {
 private held = new Map<string, number>();
 private pending = new Map<string, number>();
 down(source: string, bit: number) { this.held.set(source, bit); this.pending.set(source, (this.pending.get(source) ?? 0) | bit); }
 /** Replace a sliding finger's direction without retaining its old queued direction. */
 move(source: string, bit: number) { this.cancel(source); if (bit) this.down(source, bit); }
 up(source: string) { this.held.delete(source); }
 cancel(source: string) { this.held.delete(source); this.pending.delete(source); }
 read() { let bits = 0; for (const value of this.pending.values()) bits |= value; for (const value of this.held.values()) bits |= value; return bits; }
 consumed() { this.pending.clear(); }
 clear() { this.pending.clear(); this.held.clear(); }
}
