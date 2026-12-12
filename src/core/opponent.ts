import type { GameDetail, MoveDetail } from './gameDetail';
import { sidePoints } from './report';

/**
 * "Opponent" reading: what the analysis can say about the other player's moves, side by side with mine. These are SIGNS,
 * never proof: only the site, with far more data, can decide that someone uses an engine. A serious mistake in a position
 * that was not lost is a sign that THAT move was human; the lack of mistakes says nothing.
 */

/** The opening is played from memory by everyone: the measures start after it. */
export const FROM_MOVE = 11;
/** A serious mistake: loses 2 pawns or more in a position that was not lost yet. */
export const SERIOUS = 200;
const ALREADY_LOST = -600;
/** "Late in the game": from this move on. */
export const LATE = 25;
/** A time spread (standard deviation / mean) under this, with enough moves, is "very even". */
const EVEN_SPREAD = 0.5;
const MIN_TIMED = 20;

export interface SeriousMistake {
  ply: number;
  /** "31." or "31..." */
  number: string;
  san: string;
  loss: number;
  late: boolean;
}

export interface SideReading {
  /** moves counted (from move 11, with the app's analysis) */
  moves: number;
  avgLoss: number | null;
  /** share (%) of the counted moves that were the engine's first choice and that were among its top 3 */
  top1: number | null;
  top3: number | null;
  serious: SeriousMistake[];
  /** time per move (ms): median and spread, when the PGN carries the clock */
  timedMoves: number;
  medianMs: number | null;
  spread: number | null;
}

export type Verdict = 'no_analysis' | 'human_signs' | 'nothing' | 'too_short';

export interface OpponentReading {
  me: SideReading;
  opponent: SideReading;
  verdict: Verdict;
  /** the time per move is very even (a sign to look at, not a verdict) */
  evenTime: boolean;
}

const LOSS_CAP = 500;

function read(d: GameDetail, side: 'white' | 'black'): SideReading {
  const mine = d.moves.filter((m) => m.side === side && m.number >= FROM_MOVE);
  const measured = mine.filter((m) => m.loss !== undefined && sidePoints(m.evalBefore, side) > ALREADY_LOST);
  const ranked = mine.filter((m) => m.rank !== undefined);
  const serious: SeriousMistake[] = measured
    .filter((m) => (m.loss ?? 0) >= SERIOUS)
    .map((m: MoveDetail) => ({ ply: m.ply, number: `${m.number}${side === 'white' ? '.' : '...'}`, san: m.san, loss: m.loss!, late: m.number >= LATE }));
  const times = mine.map((m) => m.spentMs).filter((s): s is number => s !== undefined && s >= 0);
  const mean = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
  const sd = times.length ? Math.sqrt(times.reduce((a, b) => a + (b - mean) ** 2, 0) / times.length) : 0;
  const sorted = [...times].sort((a, b) => a - b);
  return {
    moves: measured.length,
    avgLoss: measured.length ? Math.round(measured.reduce((s, m) => s + Math.min(LOSS_CAP, m.loss ?? 0), 0) / measured.length) : null,
    top1: ranked.length ? Math.round((ranked.filter((m) => m.rank === 1).length / ranked.length) * 100) : null,
    top3: ranked.length ? Math.round((ranked.filter((m) => (m.rank ?? 99) <= 3).length / ranked.length) * 100) : null,
    serious,
    timedMoves: times.length,
    medianMs: sorted.length ? sorted[sorted.length >> 1]! : null,
    spread: times.length && mean > 0 ? Math.round((sd / mean) * 100) / 100 : null,
  };
}

export function readOpponent(d: GameDetail, mySide: 'white' | 'black'): OpponentReading {
  const other = mySide === 'white' ? 'black' : 'white';
  const me = read(d, mySide);
  const opponent = read(d, other);
  const evenTime = opponent.timedMoves >= MIN_TIMED && opponent.spread !== null && opponent.spread < EVEN_SPREAD;
  let verdict: Verdict;
  if (d.evaluationSource !== 'analise') verdict = 'no_analysis';
  else if (opponent.moves < 8) verdict = 'too_short';
  else if (opponent.serious.length > 0) verdict = 'human_signs';
  else verdict = 'nothing';
  return { me, opponent, verdict, evenTime };
}
