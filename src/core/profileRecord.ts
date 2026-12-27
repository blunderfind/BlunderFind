/**
 * The profile record of one game, from what is stored about it. Used by the main process and by its helpers (one per
 * processor core), so both make the very same record.
 */
import { applyAnalysis, type SavedAnalysis } from './analysis';
import { detailGame } from './gameDetail';
import { gameFromSummary, type ProfileGame } from './profile';
import { summarizeGame } from './report';

export interface RecordJob {
  /** the cache key the answer goes back under */
  key: string;
  id: string;
  pgn: string;
  white: string;
  black: string;
  origin: Parameters<typeof gameFromSummary>[3];
  fromFen: boolean;
  clocks?: (string | null)[];
  analysis?: SavedAnalysis;
}

export function profileRecord(job: RecordJob, names: string[]): ProfileGame | null {
  try {
    const detail = detailGame(job.pgn, { clocks: job.clocks });
    const d = job.analysis ? applyAnalysis(detail, job.analysis) : detail;
    const r = summarizeGame(d, { white: job.white, black: job.black }, names);
    return r ? gameFromSummary(job.id, d, r, job.origin, job.fromFen) : null;
  } catch {
    return null; // a PGN that does not open does not bring the profile down
  }
}
