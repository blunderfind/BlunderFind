import { UciEngine, type ProcessConfig } from './uci';
import { chanceOf, isSeeable, kindOf, parsePolicy, seeableCandidates, type SeeableError } from './seeable';
import type { GameDetail } from './gameDetail';

export interface SeeableGame {
  id: string;
  side: 'white' | 'black';
}

/** Asks Maia about my serious mistakes of each game. `cache` keeps the answer of a game already asked about. */
export async function searchSeeable(
  engine: ProcessConfig & { options?: Record<string, string> },
  games: SeeableGame[],
  /** `detail` is only called for a game that is not in the cache yet: reading the game is the slow part */
  load: (id: string) => { key: string; detail: () => GameDetail } | undefined,
  cache: Map<string, SeeableError[]>,
  progress: (done: number, total: number) => void,
): Promise<SeeableError[]> {
  let maia: UciEngine | undefined;
  const found: SeeableError[] = [];
  try {
    for (const [i, game] of games.entries()) {
      progress(i, games.length);
      const loaded = load(game.id);
      if (!loaded) continue;
      const key = `${loaded.key}|${game.side}`;
      let errors = cache.get(key);
      if (errors?.some((e) => !e.kind)) {
        // saved before the kind existed: it is read from the game again, without asking Maia
        const d = loaded.detail();
        errors = errors.map((e) => ({ ...e, kind: e.kind ?? kindOf(d, d.moves[e.ply - 1]!) }));
        cache.set(key, errors);
      }
      if (!errors) {
        errors = [];
        const d = loaded.detail();
        for (const move of seeableCandidates(d, game.side)) {
          if (!maia) {
            maia = UciEngine.open(engine);
            await maia.present();
            for (const [name, value] of Object.entries(engine.options ?? {})) await maia.setOption(name, value);
            await maia.setOption('VerboseMoveStats', 'true');
            await maia.ready();
          }
          const policy = parsePolicy(await maia.moveStats(d.initialFen, d.moves.slice(0, move.ply - 1).map((m) => m.uci)));
          const played = chanceOf(policy, move.uci);
          const natural = chanceOf(policy, move.bestUci!);
          if (isSeeable(played, natural)) {
            errors.push({ id: game.id, ply: move.ply, number: move.number, side: move.side, san: move.san, best: move.best!, loss: move.loss!, played: played!, natural: natural!, kind: kindOf(d, move) });
          }
        }
        cache.set(key, errors);
      }
      found.push(...errors);
    }
  } finally {
    await maia?.finish();
  }
  return found;
}
