import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { loses } from './threat';
import { motifOf, type MotifFound } from './motif';

/**
 * What a move does, said only with the rules of chess and the usual piece values (no engine): what it starts to
 * threaten, which of my pieces it takes out of danger, which it defends and which undefended one it now protects. It
 * completes the answer to "why was that move better?". A quiet positional move gives nothing: it is better to say
 * nothing than to invent a reason. Pawns and kings are left out as targets (a check is said apart).
 */

export interface PieceAt {
  piece: PieceSymbol;
  square: Square;
}

export interface MoveIdeas {
  /** the classic tactic, when the move is one */
  motif?: MotifFound;
  /** the pieces the tactic is about */
  motifPieces: PieceAt[];
  /** enemy pieces that can now be won and could not before (besides those of the tactic) */
  threatens: PieceAt[];
  /** the moved piece could be won where it stood and is safe where it went */
  rescues?: PieceAt;
  /** other pieces of mine that could be won before and cannot now */
  saves: PieceAt[];
  /** other pieces of mine that had no defender and now have one (without being attacked) */
  protects: PieceAt[];
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
/** How many pieces of each kind the answer names at most. */
const MAX = 2;

const piecesOf = (x: Chess, color: 'w' | 'b'): PieceAt[] =>
  x
    .board()
    .flat()
    .filter((c) => c !== null && c.color === color && c.type !== 'p' && c.type !== 'k')
    .map((c) => ({ piece: c!.type, square: c!.square }))
    .sort((a, b) => VALUE[b.piece] - VALUE[a.piece] || a.square.localeCompare(b.square));

export function moveIdeas(fenBefore: string, uci: string): MoveIdeas | undefined {
  try {
    const before = new Chess(fenBefore);
    const after = new Chess(fenBefore);
    const move = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const me = move.color;
    const them = me === 'w' ? 'b' : 'w';
    const motif = motifOf(fenBefore, uci);
    const motifPieces: PieceAt[] = (motif?.targets ?? []).flatMap((square) => {
      const p = after.get(square);
      return p ? [{ piece: p.type, square }] : [];
    });

    // the move gives the piece away: its threats are not real (a capture of something as valuable is a trade)
    const givenAway = loses(after, move.to) && !(move.captured && VALUE[move.captured] >= VALUE[move.piece]);
    const real = (target: Square): boolean => after.attackers(target, me).some((a) => !(a === move.to && givenAway) && (a === move.to || !loses(after, a)));
    const threatens = piecesOf(after, them).filter((p) => !motif?.targets.includes(p.square) && !loses(before, p.square) && loses(after, p.square) && real(p.square));

    const moved = move.piece !== 'p' && move.piece !== 'k';
    const rescues = moved && !move.captured && loses(before, move.from) && !loses(after, move.to) ? { piece: move.piece, square: move.from } : undefined;

    const others = piecesOf(after, me).filter((p) => p.square !== move.to && before.get(p.square)?.color === me);
    const saves = others.filter((p) => loses(before, p.square) && !loses(after, p.square));
    const protects = others.filter((p) => !saves.includes(p) && before.attackers(p.square, me).length === 0 && before.attackers(p.square, them).length === 0 && after.attackers(p.square, me).length > 0);

    return { ...(motif ? { motif } : {}), motifPieces, threatens: threatens.slice(0, MAX), ...(rescues ? { rescues } : {}), saves: saves.slice(0, MAX), protects: protects.slice(0, MAX) };
  } catch {
    return undefined;
  }
}
