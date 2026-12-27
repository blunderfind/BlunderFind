import type { GameSummary } from './library';

/**
 * Chooses which games to send for analysis: the N most recent ones not yet analyzed. By default of any result (so the
 * conversion and accuracy numbers stay honest); `soDerrotas` focuses on losses, but then the sample is only losses
 * and some figures become biased (the UI warns). `semAvaliacao` skips those that already came with an evaluation in
 * the PGN (to widen the sample with games that have none yet). "From a position" games (training) are left out. The
 * newest come first, and the queue follows that order.
 */
export function pickRecent(
  partidas: GameSummary[],
  quantas: number,
  soDerrotas: boolean,
  resultadoMeu: (p: GameSummary) => 'win' | 'loss' | 'draw' | null,
  semAvaliacao = false,
): string[] {
  // an unknown date ("????.??.??") counts as the oldest, not as the newest
  const chave = (p: GameSummary): string => (/^\d/.test(p.date) ? p.date : '');
  return partidas
    .filter((p) => !p.analyzed && !p.fromFen && !p.example && !p.study && (!semAvaliacao || p.evals === 0) && (!soDerrotas || resultadoMeu(p) === 'loss'))
    .sort((a, b) => chave(b).localeCompare(chave(a)) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, Math.floor(quantas)))
    .map((p) => p.id);
}
