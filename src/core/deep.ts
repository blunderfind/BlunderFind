import type { GameDetail, MoveDetail } from './gameDetail';

/** A move deserves a deeper look when it lost a pawn or more, or let a mate slip. */
export const DEEP_MIN_LOSS = 100;
/** At most this many moves per game are deepened (the biggest losses first): the time grows with each one. */
export const DEEP_MAX_MOVES = 8;

/** The plies (1 = first move) of the game's critical moves, in game order, biggest losses first when there are too many. */
export function criticalForDeepening(d: GameDetail, max: number = DEEP_MAX_MOVES): number[] {
  const peso = (l: MoveDetail): number => (l.missedMate !== undefined ? 10000 : (l.loss ?? 0));
  return d.moves
    .filter((l) => (l.loss ?? 0) >= DEEP_MIN_LOSS || l.missedMate !== undefined)
    .sort((x, y) => peso(y) - peso(x))
    .slice(0, max)
    .map((l) => l.ply)
    .sort((x, y) => x - y);
}

export type DeepVerdict = 'same' | 'milder' | 'smaller' | 'harsher' | 'no_mate';

/** How the deeper reading of a move compares with the first one. */
export function deepVerdict(l: MoveDetail): DeepVerdict | undefined {
  const d = l.deep;
  if (!d) return undefined;
  if (l.missedMate !== undefined && d.missedMate === undefined) return 'no_mate';
  const antes = l.loss ?? 0;
  if (d.loss < 100 && antes >= 100) return 'milder';
  if (d.loss >= 100 && d.loss > antes + 100) return 'harsher';
  if (d.loss >= 100 && d.loss < antes - 100) return 'smaller';
  return 'same';
}
