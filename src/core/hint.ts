import { Chess } from 'chess.js';
import type { GameDetail } from './gameDetail';
import { quietThreat } from './threat';

/**
 * "I want a hint", in annotate-first mode: a question to think about, never the answer. The two specific questions came
 * from real games and only appear when the rules of chess show they apply to a move that lost at least one pawn.
 */

export type HintKey = 'hint.which_piece' | 'hint.escape' | 'hint.general';

const MIN_LOSS = 100;

export function hintFor(d: GameDetail, ply: number): HintKey {
  const move = d.moves[ply - 1];
  if (!move || (move.loss ?? 0) < MIN_LOSS) return 'hint.general';
  const fen = ply === 1 ? d.initialFen : d.moves[ply - 2]!.fen;
  // took on a square where another piece should have been the one to take
  if (move.bestUci && move.uci.slice(2, 4) === move.bestUci.slice(2, 4) && move.uci.slice(0, 2) !== move.bestUci.slice(0, 2)) {
    try {
      const x = new Chess(fen);
      const played = x.move({ from: move.uci.slice(0, 2), to: move.uci.slice(2, 4), promotion: move.uci[4] });
      if (played.captured) return 'hint.which_piece';
    } catch {
      return 'hint.general';
    }
  }
  if (quietThreat(fen, move.uci, move.refutationUci)?.blockedByMe) return 'hint.escape';
  return 'hint.general';
}
