import type { Config } from './config';

/**
 * How many games to analyze at the same time. With a fixed depth, giving one game more threads yields little; it is
 * worth more to analyze several games together, each with few threads. `nucleos` are the machine's logical
 * processors.
 *
 * Automatic (0): a third of the logical processors, at least 1 (8 → 2; a 2-core Celeron → 1). Anyone who wants more,
 * and has good ventilation, chooses it in Settings. This file uses nothing from Node, so the UI can estimate the time
 * with the same rule.
 */
export function parallelAnalyses(c: Pick<Config, 'parallelAnalyses'>, nucleos: number): number {
  const n = Math.max(1, Math.floor(nucleos));
  if (c.parallelAnalyses > 0) return Math.min(c.parallelAnalyses, n);
  return Math.max(1, Math.floor(n / 3));
}

/** The threads of each engine: half of the logical processors, divided among the games running together. */
export function threadsPerAnalysis(simultaneas: number, nucleos: number): number {
  return Math.max(1, Math.floor(Math.floor(nucleos) / 2 / Math.max(1, simultaneas)));
}
