import {englishCopy}from'./i18n.ts';
import { createGame, type Rules, type Game } from './sim.ts';
import { PRESETS } from './presets.ts';
export type MatchSetup = {
  kind: 'solo' | 'local' | 'dummy';
  rules: Rules;
  difficulty: number;
  preset?: string;
};
export function createOfflineMatch(setup: MatchSetup) {
  if (![.15, .5, 2, 3].includes(setup.difficulty)) throw new Error('Invalid CPU difficulty');
  const g = createGame(structuredClone(setup.rules));
  g.engine.S.p0ai = setup.kind === 'solo';
  g.engine.S.p0diff = setup.difficulty;
  g.engine.S.p0elite = setup.difficulty === 3;
  if (setup.preset) {
    const index = PRESETS.findIndex(p => p[0] === setup.preset);
    if (index < 0) throw new Error('Invalid original challenge');
    g.engine.audio.length = 0;
    g.engine.S.secretlvl = Math.max(1, index - 2);
    g.engine.run(setup.preset);
    g.engine.run('root/frame_863');
  }
  return g;
}
export function nextSecret(preset: string | undefined, winner: number) {
  const i = PRESETS.findIndex(p => p[0] === preset);
  return winner === 0 && i >= 3 && i < PRESETS.length - 1 ? PRESETS[i + 1][0] : null;
}

export function matchDescription(g: Game, kind: string) {
  const s = g.engine.S;
  const stages = ['Treetop', 'Pitfall', 'City', 'Snow'];
  const player = (p: number) => `${s[`p${p}chars`] === 'fawn1' ? 'SHIIRI' : 'MORAKU'} · HP ${s.suddenmode ? '한 번 피격' : Number((s[`p${p}hp`] / 4.6).toFixed(2)) + '%'}`;
  const modes = ['sudden', 'stoneskin', 'ice', 'decay', 'bounce', 'nofall', 'falldeath', 'virus', 'powersh', 'jinx', 'poison', 'invis', 'blackout', 'juggle', 'mirror', 'upsidedown', 'morph', 'banzai', 'heatseek'].filter(m => s[m + 'mode']).map(m => englishCopy(m.toUpperCase()));
  const opponent = kind === 'online' ? '온라인 2인' : s.p0ai ? `CPU ${englishCopy(s.p0elite ? 'Elite' : s.p0diff === 2 ? 'Hard' : s.p0diff === .5 ? 'Normal' : 'Easy')}` : kind === 'local' ? '로컬 2인' : '조작 연습';
  return `${englishCopy(stages[s.lvl - 1])} / P1 ${player(1)} / P2 ${player(0)} / ${opponent}${s.hyper ? ' / Hyper' : ''}${modes.length ? ' / ' + modes.join(' · ') : ''}`;
}
