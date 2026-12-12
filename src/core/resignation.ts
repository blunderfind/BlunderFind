import type { GameDetail } from './gameDetail';

/** From this evaluation down (centipawns, from the player's side) the position counts as lost. */
export const LOST_LIMIT = -300;

/**
 * From this evaluation up (centipawns, from the player's side) a resignation is not plausible: nobody gives up a position
 * that is better for them. Such a loss was most likely on time or by abandonment, which the PGN does not always say
 * (some programs rewrite the termination as "Normal"), so it is left out of everything about resignations.
 */
export const UNLIKELY_RESIGN_LIMIT = 100;

/** From this evaluation up (centipawns, from the player's side) the position counts as won. */
export const WON_LIMIT = 300;

/** A game that ended by resignation: who gave up, and at which half-move (the last one played). */
export interface Resignation {
  loser: 'white' | 'black';
  ply: number;
  /** the PGN itself says it was a resignation (otherwise it is a deduction from the result) */
  declared: boolean;
}

/**
 * Did this game end by resignation? When the last comment of the PGN says so ("White resigns."), it is certain, and so is
 * the opposite ("wins on time", "wins by checkmate"). Without it, Lichess writes "Normal" for mate and for resignation
 * alike, so it is deduced: a decisive result whose last move is not a mate and whose termination is not a loss on time or
 * an abandonment. It says nothing about why the player resigned.
 */
export function resignationOf(d: GameDetail): Resignation | undefined {
  const resultado = d.headers['Result'];
  const perdedor = resultado === '1-0' ? 'black' : resultado === '0-1' ? 'white' : undefined;
  const ultimo = d.moves[d.moves.length - 1];
  if (!perdedor || !ultimo) return undefined;
  if (d.declaredEnd === 'resignation') return { loser: perdedor, ply: d.moves.length, declared: true };
  if (d.declaredEnd) return undefined; // time, abandonment or mate: said by the PGN
  if (ultimo.san.includes('#')) return undefined;
  if (/time|abandon|forfeit|rules/i.test(d.headers['Termination'] ?? '')) return undefined;
  return { loser: perdedor, ply: d.moves.length, declared: false };
}
