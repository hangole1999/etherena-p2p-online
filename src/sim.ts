import { Engine } from './port/runtime.js';
export const HZ = 35,
  HP = 460,
  SHIELD = 106;
export const KEY = {
  left: 1,
  right: 2,
  jump: 4,
  shield: 8,
  sword: 16,
  upper: 32,
  ball: 64,
  anchor: 128,
  whip: 256,
  aura: 512
} as const;
export const MODES = ['sudden', 'stoneskin', 'ice', 'decay', 'bounce', 'nofall', 'falldeath', 'virus', 'powersh', 'jinx', 'poison', 'invis', 'blackout', 'juggle', 'mirror', 'upsidedown', 'morph', 'banzai', 'heatseek'] as const;
export type Rules = {
  stage: number;
  fighters: [number, number];
  legacyProjectile: boolean;
  modes?: string[];
  hyper?: boolean;
  hp?: [number, number];
};
export type Game = ReturnType<typeof createGame>;
export function validRules(v: unknown): v is Rules {
  if (!v || typeof v !== 'object') return false;
  const r = v as Rules;
  return Number.isInteger(r.stage) && r.stage >= 0 && r.stage < 4 && Array.isArray(r.fighters) && r.fighters.length === 2 && r.fighters.every(x => x === 0 || x === 1) && r.legacyProjectile === true && (r.modes === undefined || Array.isArray(r.modes) && r.modes.length <= 19 && r.modes.every(x => MODES.includes(x as typeof MODES[number])) && new Set(r.modes).size === r.modes.length) && (r.hyper === undefined || typeof r.hyper === 'boolean') && (r.hp === undefined || Array.isArray(r.hp) && r.hp.length === 2 && r.hp.every(x => [25, 50, 75, 100, 125, 150, 175, 200, 30000].includes(x)));
}
export function createGame(rules: Rules = {
  stage: 0,
  fighters: [0, 0],
  legacyProjectile: true
}, ready = 141) {
  if (!validRules(rules)) throw new Error('Invalid original match settings');
  const engine = new Engine(rules);
  if (ready) for (const p of [0, 1]) engine.S[`p${p}a`].gotoAndPlay('intro');
  return {
    version: 4,
    engine,
    rules: structuredClone(rules),
    tick: 0,
    phase: (ready ? 'ready' : 'fight') as 'ready' | 'fight' | 'over',
    ready,
    winner: -1,
    get fighters() {
      const s = engine.S;
      return [1, 0].map(p => ({
        x: s[`p${p}a`]._x,
        y: s[`p${p}a`]._y,
        hp: s[`p${p}hp`],
        shield: s[`p${p}sh`],
        kind: s[`p${p}chars`] === 'fawn1' ? 1 : 0,
        frame: s[`p${p}a`]._currentframe
      }));
    }
  };
}
export function step(g: Game, inputs: readonly number[]) {
  if (inputs.length !== 2 || inputs.some(x => !Number.isInteger(x) || x < 0 || x > 1023)) throw new Error('Invalid input');
  g.tick++;
  if (g.ready > 0) {
    for (const c of [...g.engine.root.display.values()]) c.advance();
    g.ready--;
    if (!g.ready) {
      g.phase = 'fight';
      g.engine.S.movs?.gotoAndStop(141);
      for (const p of [0, 1]) g.engine.S[`p${p}a`].gotoAndPlay('idle');
    }
    return g;
  }
  g.engine.step(inputs);
  if (g.engine.S.gameover) {
    g.phase = 'over';
    g.winner = g.engine.S.p0hp > 0 ? 1 : g.engine.S.p1hp > 0 ? 0 : -1;
  }
  return g;
}
export function cpu(g: Game, _slot: number) {
  g.engine.S.p0ai = true;
  return 0;
}
export function snapshot(g: Game) {
  return {
    version: g.version,
    tick: g.tick,
    ready: g.ready,
    phase: g.phase,
    rules: g.rules,
    engine: g.engine.snapshot()
  };
}
