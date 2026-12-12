import type { MoveDetail } from './gameDetail';

/** "What would you play now?": compares the chosen move with what the analysis already has, without a new search. */

export type TryVerdict = 'try.best' | 'try.good' | 'try.game_ok' | 'try.game' | 'try.no';

/** Same margin the questions use to call an alternative "also good" (in centipawns). */
const GOOD_MARGIN = 50;
/** The game move is only called a mistake from an inaccuracy on (same limit the questions use). */
const INACCURACY = 40;

export function judgeTry(move: Pick<MoveDetail, 'alternatives' | 'uci' | 'loss' | 'missedMate'>, uci: string): TryVerdict {
  const alternatives = move.alternatives ?? [];
  const best = alternatives[0];
  if (best && uci === best.uci) return 'try.best';
  const mine = alternatives.find((a) => a.uci === uci);
  if (best && mine) {
    const bothMate = best.mate !== undefined && mine.mate !== undefined && best.mate > 0 === mine.mate > 0;
    const close = best.mate === undefined && mine.mate === undefined && best.cp !== undefined && mine.cp !== undefined && Math.abs(best.cp - mine.cp) <= GOOD_MARGIN;
    if (bothMate || close) return 'try.good';
  }
  if (uci !== move.uci) return 'try.no';
  // the move of the game may be fine without being one of the three the analysis kept
  return move.loss !== undefined && move.loss < INACCURACY && move.missedMate === undefined ? 'try.game_ok' : 'try.game';
}

export const solved = (v: TryVerdict): boolean => v === 'try.best' || v === 'try.good' || v === 'try.game_ok';
