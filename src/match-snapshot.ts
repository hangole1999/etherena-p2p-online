import type { Game } from './sim.ts';

/** The 35 Hz state changes only on a tick or when a match is replaced. */
export function createMatchSnapshot() {
  let previous: Game | null = null, tick = -1, snapshot = '';
  return (game: Game) => {
    if (game !== previous || game.tick !== tick) {
      snapshot = JSON.stringify({ tick: game.tick, fighters: game.fighters, trace: game.engine.trace() });
      previous = game; tick = game.tick;
    }
    return snapshot;
  };
}
