import { Chess, type Square } from 'chess.js';

/**
 * Where the opponent's punishing reply hit: the piece I had just moved, something else I left behind, or my king. Only
 * rules of chess, no engine: it reads the first reply, the same one that gives the mistake its kind.
 */

export type Blow = 'landed_free' | 'landed_trade' | 'left_loose' | 'left_defence' | 'left_trade' | 'left_line' | 'check';

/** The groups of the card, in the order they are shown. */
export const BLOW_GROUPS: { id: 'landed' | 'left' | 'check'; blows: Blow[] }[] = [
  { id: 'landed', blows: ['landed_free', 'landed_trade'] },
  { id: 'left', blows: ['left_trade', 'left_loose', 'left_defence', 'left_line'] },
  { id: 'check', blows: ['check'] },
];

const uciMove = (x: Chess, uci: string) => x.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const coords = (s: string): [number, number] => [s.charCodeAt(0) - 97, Number(s[1]) - 1];

/** Is `mid` strictly between `from` and `to` on the same rank, file or diagonal? */
function between(from: string, mid: string, to: string): boolean {
  const [a, m, b] = [coords(from), coords(mid), coords(to)];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (!(dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy))) return false;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 1; i < n; i++) if (a[0] + (dx / n) * i === m[0] && a[1] + (dy / n) * i === m[1]) return true;
  return false;
}

export function whereBlow(fenBefore: string, played: string, answer: string | undefined): Blow | undefined {
  if (!answer) return undefined;
  try {
    const x = new Chess(fenBefore);
    const mine = uciMove(x, played);
    const me = mine.color;
    const them = me === 'w' ? 'b' : 'w';
    const afterMine = new Chess(x.fen());
    const reply = uciMove(x, answer);
    const target = reply.to as Square;
    if (reply.captured && target === mine.to) {
      return x.moves({ verbose: true }).some((m) => m.to === target) ? 'landed_trade' : 'landed_free';
    }
    if ('brq'.includes(reply.piece) && between(reply.from, mine.from, reply.to)) return 'left_line';
    if (reply.captured) {
      const before = new Chess(fenBefore);
      if (before.get(target)?.color !== me || !before.isAttacked(target, them)) return undefined;
      if (afterMine.isAttacked(target, me)) return 'left_trade';
      return before.isAttacked(target, me) ? 'left_defence' : 'left_loose';
    }
    return /[+#]/.test(reply.san) ? 'check' : undefined;
  } catch {
    return undefined;
  }
}

/* ---------- the mirror: where the gift was ---------- */

export type Gift = 'gift_wrong_piece' | 'gift_landed_free' | 'gift_landed_trade' | 'gift_trade' | 'gift_loose' | 'gift_defence' | 'gift_line' | 'gift_mate' | 'gift_check' | 'gift_threat' | 'gift_quiet';

export const GIFT_GROUPS: { id: 'wrong' | 'landed' | 'left' | 'king' | 'quiet'; gifts: Gift[] }[] = [
  { id: 'wrong', gifts: ['gift_wrong_piece'] },
  { id: 'landed', gifts: ['gift_landed_free', 'gift_landed_trade'] },
  { id: 'left', gifts: ['gift_trade', 'gift_loose', 'gift_defence', 'gift_line'] },
  { id: 'king', gifts: ['gift_mate', 'gift_check'] },
  { id: 'quiet', gifts: ['gift_threat', 'gift_quiet'] },
];

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Does the piece now on `from` hit a piece (not a pawn, not the king) that has no defender or is worth more? */
function attacksSomething(x: Chess, from: Square, me: 'w' | 'b'): boolean {
  const them = me === 'w' ? 'b' : 'w';
  const mine = x.get(from);
  return x
    .board()
    .flat()
    .some((c) => c !== null && c.color === them && c.type !== 'p' && c.type !== 'k' && x.attackers(c.square, me).includes(from) && (!x.isAttacked(c.square, them) || VALUE[mine!.type]! < VALUE[c.type]!));
}

/**
 * The opponent blundered (`theirs`, played from `fenBefore`) and I did not take it: where the engine's best move was.
 * `mate` says that move started a forced mate; `played` is what I did instead.
 */
export function whereGift(fenBefore: string, theirs: string, best: string | undefined, mate: boolean, played?: string): Gift | undefined {
  if (!best) return undefined;
  try {
    const x = new Chess(fenBefore);
    const their = uciMove(x, theirs);
    const them = their.color;
    const afterTheirs = new Chess(x.fen());
    const mine = uciMove(x, best);
    const target = mine.to as Square;
    if (mate) return 'gift_mate';
    // I did take on that square, only with the wrong piece: that is not a gift I failed to see
    if (mine.captured && played && uciMove(new Chess(afterTheirs.fen()), played).captured && played.slice(2, 4) === mine.to) return 'gift_wrong_piece';
    if (mine.captured && target === their.to) return x.moves({ verbose: true }).some((m) => m.to === target) ? 'gift_landed_trade' : 'gift_landed_free';
    if (mine.captured) {
      if ('brq'.includes(mine.piece) && between(mine.from, their.from, mine.to)) return 'gift_line';
      if (afterTheirs.isAttacked(target, them)) return 'gift_trade';
      return new Chess(fenBefore).isAttacked(target, them) ? 'gift_defence' : 'gift_loose';
    }
    if (/[+#]/.test(mine.san)) return 'gift_check';
    return attacksSomething(x, target, mine.color) ? 'gift_threat' : 'gift_quiet';
  } catch {
    return undefined;
  }
}
