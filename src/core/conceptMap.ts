import { MOTIFS, type Motif } from './motif';
import type { Gift } from './blow';
import type { ProfileGame } from './profile';

/**
 * The concept map: for each idea a beginner learns (the four classic tactics and the undefended piece), what the player
 * does with it, on the two sides. A chance belongs to an idea when the engine's best move was that idea. Taken: my move
 * did not give the advantage back (the same criterion as the "chances taken" card). Missed: it went back. Suffered: it
 * was the reply that decided a loss. Only counts of games the program already reads, no new analysis, and no state is
 * given without enough cases: for a beginner, "not enough data" is better than a verdict that may be wrong.
 */

export type ConceptId = Motif | 'loose_piece';

/** The map's concepts, in the order they are shown. */
export const CONCEPTS: ConceptId[] = [...MOTIFS, 'loose_piece'];

export type ConceptState = 'mastered' | 'learning' | 'needs_work' | 'few_data';

export interface Concept {
  id: ConceptId;
  /** the chances of this kind I took */
  taken: number;
  /** the chances of this kind that went back */
  missed: number;
  /** the losses decided by a reply of this kind */
  suffered: number;
  /** all the losses by one move (what `suffered` is a share of) */
  losses: number;
  state: ConceptState;
  /** the games behind each number (a game once, even with two cases), with the move of the first case in each */
  takenAt: Map<string, number>;
  missedAt: Map<string, number>;
  sufferedAt: Map<string, number>;
}

/** Chances of one kind needed (taken + missed) before the map says "mastered" or blames the player for missing them. */
export const MIN_CHANCES = 15;
/** Share of the chances taken from which a concept counts as mastered. */
export const MASTERED_FROM = 0.8;
/** Share of the chances taken below which (with enough chances) a concept needs work. */
export const WORK_BELOW = 0.5;
/** Share of the one-move losses decided by one idea from which it needs work, whatever the chances (and at least this many losses). */
export const SUFFERED_WORK_SHARE = 0.2;
export const SUFFERED_WORK_MIN = 5;
/** From this share of the losses, an idea cannot count as mastered. */
export const SUFFERED_BLOCKS_MASTERY = 0.1;

/** The gifts that are an undefended piece: the one that just moved, or another one left behind. */
const FREE_PIECE: Gift[] = ['gift_loose', 'gift_landed_free'];

const matches = (id: ConceptId, c: { gift?: Gift; motif?: Motif }): boolean => (id === 'loose_piece' ? c.gift !== undefined && FREE_PIECE.includes(c.gift) : c.motif === id);

/** The state of a concept from its counts (`losses`: all the one-move losses, which `suffered` is a share of). */
export function stateOf(taken: number, missed: number, suffered: number, losses: number): ConceptState {
  const chances = taken + missed;
  const rate = chances > 0 ? taken / chances : 0;
  const share = losses > 0 ? suffered / losses : 0;
  if ((suffered >= SUFFERED_WORK_MIN && share >= SUFFERED_WORK_SHARE) || (chances >= MIN_CHANCES && rate < WORK_BELOW)) return 'needs_work';
  if (chances < MIN_CHANCES) return 'few_data';
  return rate >= MASTERED_FROM && share < SUFFERED_BLOCKS_MASTERY ? 'mastered' : 'learning';
}

export function conceptMap(games: ProfileGame[]): Concept[] {
  const losses = games.filter((p) => p.lossByOneMove && p.decisive).length;
  return CONCEPTS.map((id) => {
    const takenAt = new Map<string, number>();
    const missedAt = new Map<string, number>();
    const sufferedAt = new Map<string, number>();
    let taken = 0;
    let missed = 0;
    for (const p of games) {
      const mine = (p.takenList ?? []).filter((c) => matches(id, c));
      const lost = (p.wastedList ?? []).filter((c) => matches(id, c));
      taken += mine.length;
      missed += lost.length;
      if (mine[0]) takenAt.set(p.id, mine[0].ply);
      if (lost[0]) missedAt.set(p.id, lost[0].ply);
      if (p.lossByOneMove && p.decisive && (id === 'loose_piece' ? p.decisive.mistakeType?.key === 'loose_piece' : p.decisive.motif === id)) sufferedAt.set(p.id, p.decisive.ply);
    }
    return { id, taken, missed, suffered: sufferedAt.size, losses, state: stateOf(taken, missed, sufferedAt.size, losses), takenAt, missedAt, sufferedAt };
  });
}
