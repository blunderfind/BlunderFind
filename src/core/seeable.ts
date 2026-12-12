import type { GameDetail, MoveDetail } from './gameDetail';
import { classifyMistake, type ErrorKey } from './mistakes';

/**
 * "Errors you could have seen": a serious mistake whose move players of your level rarely choose, while the best one is a
 * natural move for them. The chances come from Maia, which imitates human players of one rating, so this is an estimate.
 */

export const SEEABLE = { minLoss: 200, alreadyLost: -600, maxPlayed: 5, minBest: 30 } as const;

export interface SeeableError {
  id: string;
  ply: number;
  number: number;
  side: 'white' | 'black';
  san: string;
  best: string;
  loss: number;
  /** chance (%) Maia gives to the move played and to the best one */
  played: number;
  natural: number;
  /** what the mistake allowed (undefined in results saved before the kind existed: filled in when asked again) */
  kind?: ErrorKey;
}

/** The kind of a mistake, from the opponent's reply (the same reading the questions and the report use). */
export function kindOf(d: GameDetail, m: MoveDetail): ErrorKey {
  const sign = m.side === 'white' ? 1 : -1;
  const mate = m.evaluation?.mate;
  const type = classifyMistake({
    fenBefore: m.ply === 1 ? d.initialFen : d.moves[m.ply - 2]!.fen,
    played: m.uci,
    answer: m.refutationUci ?? d.moves[m.ply]?.uci,
    number: m.number,
    mateAgainst: mate !== undefined && m.evaluation?.end === undefined && mate * sign < 0 ? Math.abs(mate) : undefined,
  });
  return type?.key ?? 'positional';
}

/** My serious mistakes in positions not yet lost (only games analyzed by the app have a best move). */
export function seeableCandidates(d: GameDetail, side: 'white' | 'black'): MoveDetail[] {
  const sign = side === 'white' ? 1 : -1;
  return d.moves.filter((m) => {
    if (m.side !== side || !m.bestUci || !m.best || (m.loss ?? 0) < SEEABLE.minLoss) return false;
    const e = m.evalBefore;
    const before = !e ? 0 : e.mate !== undefined ? sign * Math.sign(e.mate) * 10000 : sign * (e.cp ?? 0);
    return before > SEEABLE.alreadyLost;
  });
}

/** "info string e2e4  (322 ) N: 0 (+ 0) (P: 50.22%) ..." (Lc0 with VerboseMoveStats) */
export function parsePolicy(lines: string[]): Map<string, number> {
  const policy = new Map<string, number>();
  for (const l of lines) {
    const m = /^info string (\w{4,5})\s+\(.*?\(P:\s*([\d.]+)%/.exec(l);
    if (m) policy.set(m[1]!, Number(m[2]));
  }
  return policy;
}

/** Lc0 may write castling as the king taking its own rook. */
const CASTLING: Record<string, string> = { e1g1: 'e1h1', e1c1: 'e1a1', e8g8: 'e8h8', e8c8: 'e8a8' };
export const chanceOf = (policy: Map<string, number>, uci: string): number | undefined => policy.get(uci) ?? (CASTLING[uci] ? policy.get(CASTLING[uci]!) : undefined);

export function isSeeable(played: number | undefined, natural: number | undefined): boolean {
  return played !== undefined && natural !== undefined && played < SEEABLE.maxPlayed && natural >= SEEABLE.minBest;
}

/** The Maia network closest to the rating (they exist from 1100 to 1900). */
export function closestMaia<T extends { name: string; family: string }>(engines: T[], rating: number): { engine: T; level: number } | undefined {
  return engines
    .filter((e) => e.family === 'maia')
    .map((engine) => ({ engine, level: Number(/\d{3,4}/.exec(engine.name)?.[0] ?? 0) }))
    .filter((e) => e.level > 0)
    .sort((a, b) => Math.abs(a.level - rating) - Math.abs(b.level - rating))[0];
}
