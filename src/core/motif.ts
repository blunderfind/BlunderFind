import { Chess, type PieceSymbol, type Square } from 'chess.js';

/**
 * The name of a tactical move, when it has one of the four classic ones. Only rules of chess and piece values, and it
 * is strict on purpose: for a beginner, no name is better than a wrong one. It is meant for a move already known to be
 * strong (the engine's best, or the reply that punished a blunder); it does not judge the move.
 */

export type Motif = 'fork' | 'pin' | 'skewer' | 'discovered';

export const MOTIFS: Motif[] = ['fork', 'pin', 'skewer', 'discovered'];

export interface MotifFound {
  motif: Motif;
  /** the enemy pieces the tactic is about */
  targets: Square[];
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const SLIDERS: Partial<Record<PieceSymbol, [number, number][]>> = {
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  q: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
};

type Color = 'w' | 'b';
interface Placed {
  square: Square;
  type: PieceSymbol;
  color: Color;
}

const square = (file: number, rank: number): Square | undefined =>
  file >= 0 && file < 8 && rank >= 0 && rank < 8 ? (`${'abcdefgh'[file]}${rank + 1}` as Square) : undefined;

/** The first `count` pieces met going from `from` in one direction. */
function along(x: Chess, from: Square, [df, dr]: [number, number], count: number): Placed[] {
  const found: Placed[] = [];
  let file = from.charCodeAt(0) - 97;
  let rank = Number(from[1]) - 1;
  while (found.length < count) {
    const at = square((file += df), (rank += dr));
    if (!at) break;
    const piece = x.get(at);
    if (piece) found.push({ square: at, type: piece.type, color: piece.color });
  }
  return found;
}

const pieces = (x: Chess, color: Color): Placed[] => x.board().flat().filter((c): c is Placed => c !== null && c.color === color);

/** Is the target worth taking with a piece of that type? (a pawn only counts when it is worth more, which never happens) */
function worth(x: Chess, target: Placed, by: PieceSymbol): boolean {
  if (target.type === 'k') return true;
  if (target.type === 'p') return false;
  return VALUE[target.type] > VALUE[by] || !x.isAttacked(target.square, target.color);
}

/** Right after my move (their turn): can they not simply take the piece, or trade it off? */
function stays(x: Chess, at: Square, type: PieceSymbol, me: Color): boolean {
  const takers = x.moves({ verbose: true }).filter((m) => m.to === at);
  if (takers.length === 0) return true;
  return x.isAttacked(at, me) && takers.every((m) => VALUE[m.piece] > VALUE[type]);
}

/** Besides `except`, does the piece I moved make a threat of its own: a check, or something worth taking? */
function secondThreat(before: Chess, after: Chess, from: Square, to: Square, me: Color, except: Square): boolean {
  const them: Color = me === 'w' ? 'b' : 'w';
  const type = after.get(to)!.type;
  return pieces(after, them).some((p) => p.square !== except && after.attackers(p.square, me).includes(to) && !before.attackers(p.square, me).includes(from) && worth(after, p, type));
}

/**
 * A rook, bishop or queen of mine that now reaches something through the square my piece left, while the piece that left
 * threatens something else: two threats at once. Without the second one the target usually just walks away.
 */
function discovered(before: Chess, after: Chess, from: Square, to: Square, me: Color): MotifFound | undefined {
  for (const slider of pieces(after, me)) {
    if (slider.square === to) continue;
    for (const direction of SLIDERS[slider.type] ?? []) {
      const hit = along(after, slider.square, direction, 1)[0];
      if (!hit || hit.color === me) continue;
      if (before.attackers(hit.square, me).includes(slider.square)) continue;
      // the line must go through the vacated square
      const was = along(before, slider.square, direction, 1)[0];
      if (was?.square !== from) continue;
      // a piece of the same or lower value that can take the attacker moves first: no threat then
      const strikesBack = after.attackers(slider.square, hit.color).includes(hit.square);
      const real = hit.type === 'k' || (worth(after, hit, slider.type) && (VALUE[hit.type] > VALUE[slider.type] || !strikesBack));
      if (real && secondThreat(before, after, from, to, me, hit.square)) {
        return { motif: 'discovered', targets: [hit.square] };
      }
    }
  }
  return undefined;
}

/** The piece I moved attacks two things worth taking, and cannot just be taken. */
function fork(before: Chess, after: Chess, from: Square, to: Square, type: PieceSymbol, me: Color): MotifFound | undefined {
  const them: Color = me === 'w' ? 'b' : 'w';
  const targets = pieces(after, them).filter((p) => after.attackers(p.square, me).includes(to) && worth(after, p, type));
  if (targets.length < 2) return undefined;
  if (targets.every((p) => before.attackers(p.square, me).includes(from))) return undefined;
  return { motif: 'fork', targets: targets.map((p) => p.square) };
}

/** Two of their pieces on one line of the piece I moved: a skewer (the bigger in front) or a pin (behind). */
function line(before: Chess, after: Chess, from: Square, to: Square, type: PieceSymbol, me: Color): MotifFound | undefined {
  let pin: MotifFound | undefined;
  for (const direction of SLIDERS[type] ?? []) {
    const [front, back] = along(after, to, direction, 2);
    if (!front || !back || front.color === me || back.color === me) continue;
    // the same line already existed before the move (the piece only slid along it)
    if (before.attackers(front.square, me).includes(from) && along(before, from, direction, 2).some((p) => p.square === back.square)) continue;
    const targets = [front.square, back.square];
    const frontIsBig = front.type === 'k' || VALUE[front.type] > VALUE[type];
    if (frontIsBig && VALUE[back.type] < VALUE[front.type] && worth(after, back, type)) return { motif: 'skewer', targets };
    const backIsBig = back.type === 'k' || VALUE[back.type] > VALUE[type];
    if (front.type !== 'p' && front.type !== 'k' && backIsBig && VALUE[back.type] > VALUE[front.type]) pin ??= { motif: 'pin', targets };
  }
  return pin;
}

export function motifOf(fenBefore: string, uci: string | undefined): MotifFound | undefined {
  if (!uci) return undefined;
  try {
    const before = new Chess(fenBefore);
    const after = new Chess(fenBefore);
    const move = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const me = move.color;
    const type = move.promotion ?? move.piece;
    const found = discovered(before, after, move.from, move.to, me);
    if (found) return found;
    if (!stays(after, move.to, type, me)) return undefined;
    return fork(before, after, move.from, move.to, type, me) ?? line(before, after, move.from, move.to, type, me);
  } catch {
    return undefined;
  }
}
