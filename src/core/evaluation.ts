import type { Evaluation } from './gameDetail';

/** Evaluation rules with no Node dependency, used by the main process and by the UI. */

/** One engine line. The score is from the point of view of the player to move in the position. */
export interface AnalysisLine {
  uci: string;
  cp?: number;
  mate?: number;
}

export interface AnalyzedPosition {
  /** best lines, the first is the best */
  lines: AnalysisLine[];
  depth?: number;
  /** the game ended here: the player to move was mated or is stalemated */
  terminal?: 'mate' | 'stalemate';
}

/** Minimum loss (in centipawns) to mark the move. */
export const LOSS_LIMITS = { imprecisao: 50, error: 100, gafe: 300 } as const;
/** Evaluation cap: mate and huge advantages count the same, so the loss does not blow up. */
export const CEILING = 1000;

const NAG_INACCURACY = 6;
const NAG_MISTAKE = 2;
const NAG_BLUNDER = 4;

export function classify(perda: number): number | undefined {
  if (perda >= LOSS_LIMITS.gafe) return NAG_BLUNDER;
  if (perda >= LOSS_LIMITS.error) return NAG_MISTAKE;
  if (perda >= LOSS_LIMITS.imprecisao) return NAG_INACCURACY;
  return undefined;
}

const clamp = (n: number) => Math.max(-CEILING, Math.min(CEILING, n));

/** Score of a line, from -CAP to +CAP, from the point of view of the player to move. */
export function points(l: { cp?: number; mate?: number }): number {
  if (l.mate !== undefined) return l.mate > 0 ? CEILING : -CEILING;
  return clamp(l.cp ?? 0);
}

/** Converts the best line of a position to White's point of view. */
export function whiteEvaluation(p: AnalyzedPosition, vezDasBrancas: boolean): Evaluation {
  if (p.terminal === 'mate') return { mate: vezDasBrancas ? -1 : 1, end: 'mate' };
  if (p.terminal === 'stalemate') return { cp: 0, end: 'stalemate' };
  const l = p.lines[0];
  if (!l) return { cp: 0 };
  const sinal = vezDasBrancas ? 1 : -1;
  return l.mate !== undefined ? { mate: sinal * l.mate } : { cp: sinal * (l.cp ?? 0) };
}

/**
 * Evaluation (stored from White's point of view) as seen by whoever is asking: for Black the sign flips. In the texts
 * ("lost 3.5 pawns: −2.8 → −6.3") the number has to fall when the move was bad, whatever the color.
 */
export function evaluationForSide(a: Evaluation, brancas: boolean): Evaluation {
  if (brancas) return a;
  return {
    ...a,
    cp: a.cp === undefined ? undefined : -a.cp,
    mate: a.mate === undefined ? undefined : -a.mate,
  };
}

/** Score of the position after the move, from the point of view of whoever just moved. */
export function pointsAfter(p: AnalyzedPosition): number {
  if (p.terminal === 'mate') return CEILING; // whoever just moved gave mate
  if (p.terminal === 'stalemate') return 0;
  const l = p.lines[0];
  return l ? -points(l) : 0;
}

/**
 * From this score on (centipawns) a position counts as decided: +14 and +7 are both "won", and going from one to the other
 * is not a mistake. Losses are measured with the scores capped here.
 */
export const DECIDED = 500;
const decided = (n: number): number => Math.max(-DECIDED, Math.min(DECIDED, n));

/**
 * How much the move worsened the position for whoever played it (centipawns, never negative). Scores beyond ±DECIDED are
 * capped first, so a move that only changes how won (or how lost) the position is costs nothing.
 */
export function moveLoss(antes: AnalyzedPosition, depois: AnalyzedPosition, jogado: string): number {
  const melhor = antes.lines[0];
  if (!melhor || melhor.uci === jogado) return 0;
  return Math.min(CEILING, Math.max(0, decided(points(melhor)) - decided(pointsAfter(depois))));
}

/**
 * A mate that the player had and let slip: the engine saw a forced mate for them (in N moves), they played something
 * else and, after that, there is no forced mate for them anymore. Returns N, or undefined.
 */
export function missedMateIn(antes: AnalyzedPosition, depois: AnalyzedPosition, jogado: string): number | undefined {
  const melhor = antes.lines[0];
  if (!melhor || melhor.mate === undefined || melhor.mate <= 0 || melhor.uci === jogado) return undefined;
  const aindaMata = depois.terminal === 'mate' || (depois.lines[0]?.mate !== undefined && depois.lines[0].mate < 0);
  return aindaMata ? undefined : melhor.mate;
}
