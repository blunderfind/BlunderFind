import { Chess, type Square } from 'chess.js';

/**
 * A quiet reply (no capture) that attacks one of my pieces: "g4 hits the bishop and it has nowhere to go". Only rules
 * of chess and the usual piece values, no engine: it says what is attacked, not what the whole line is worth.
 */

export interface Threat {
  /** the reply, in SAN */
  reply: string;
  piece: string;
  square: string;
  /** the attacked piece has no square where it is not lost */
  trapped: boolean;
  /** my own move now stands on a square the piece could have fled to */
  blockedByMe: boolean;
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const uciMove = (x: Chess, uci: string) => x.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Would the opponent win material by taking the piece that stands on `square`? */
export function loses(x: Chess, square: Square): boolean {
  const mine = x.get(square);
  if (!mine) return false;
  const attackers = x.attackers(square, mine.color === 'w' ? 'b' : 'w');
  if (attackers.length === 0) return false;
  if (x.attackers(square, mine.color).length === 0) return true;
  return attackers.some((a) => VALUE[x.get(a)!.type]! < VALUE[mine.type]!);
}

/** May the piece on `from` go to `to` without being lost there (a capture worth as much as itself also counts)? */
function safeMove(fen: string, from: Square, to: Square): boolean {
  const x = new Chess(fen);
  const m = x.moves({ square: from, verbose: true }).find((c) => c.to === to);
  if (!m) return false;
  x.move({ from, to, promotion: m.promotion });
  if (m.captured && VALUE[m.captured]! >= VALUE[m.piece]!) return true;
  return !loses(x, to);
}

export function quietThreat(fenBefore: string, played: string, answer: string | undefined): Threat | undefined {
  if (!answer) return undefined;
  try {
    const x = new Chess(fenBefore);
    const mine = uciMove(x, played);
    const reply = uciMove(x, answer);
    if (reply.captured || /[+#]/.test(reply.san)) return undefined;
    const attacker = reply.to as Square;
    const targets = x
      .board()
      .flat()
      .filter((c) => c && c.color === mine.color && c.type !== 'p' && c.type !== 'k')
      .filter((c) => x.attackers(c!.square, reply.color).includes(attacker) && loses(x, c!.square))
      .sort((a, b) => VALUE[b!.type]! - VALUE[a!.type]!);
    const target = targets[0];
    if (!target) return undefined;
    const fen = x.fen();
    const from = target.square;
    // another way out: taking the attacker with something, without losing material by it
    const attackerCanBeTaken = x
      .moves({ verbose: true })
      .some((m) => m.to === attacker && (VALUE[m.piece]! <= VALUE[reply.piece]! || safeAfter(fen, m.from, attacker)));
    const trapped = !attackerCanBeTaken && !x.moves({ square: from, verbose: true }).some((m) => safeMove(fen, from, m.to));
    // without my piece on the square it moved to, would the attacked piece have had a safe retreat there?
    const without = new Chess(fen);
    without.remove(mine.to as Square);
    const blockedByMe = trapped && mine.to !== from && safeMove(without.fen(), from, mine.to as Square);
    return { reply: reply.san, piece: target.type, square: from, trapped, blockedByMe };
  } catch {
    return undefined;
  }
}

function safeAfter(fen: string, from: Square, to: Square): boolean {
  const x = new Chess(fen);
  x.move({ from, to, promotion: 'q' });
  return !loses(x, to);
}
