import { OPENINGS } from './openingsData';

export interface Opening {
  eco: string;
  name: string;
}

/**
 * The opening the game is in after `ply` half-moves: the last position up to there that has a name. Once the game leaves
 * the known lines, the last name stays. Positions are compared, not moves, so a different move order is recognized too.
 */
export function openingAt(moves: { fen: string }[], ply: number): Opening | undefined {
  for (let i = Math.min(ply, moves.length) - 1; i >= 0; i--) {
    const found = OPENINGS[moves[i]!.fen.split(' ').slice(0, 3).join(' ')];
    if (found) {
      const [eco, name] = found.split('|') as [string, string];
      return { eco, name };
    }
  }
  return undefined;
}
