import type { ProfileGame } from './profile';

/**
 * The green side of the diagnosis: what the player already does well, counted from the same games as the weak spots.
 * Plain counts, no promise: a card only shows up when there is something to count.
 */
export type StrengthId = 'chances' | 'stronger' | 'converted' | 'clean';

export interface Strength {
  id: StrengthId;
  /** the big number of the card */
  count: number;
  /** out of how many (chances given, games against much stronger players, games with a big advantage, games read) */
  of: number;
  /** the games that make up the number */
  ids: string[];
}

/** "Much stronger": 200 rating points or more above me. */
const MUCH_STRONGER = 200;
/** A big advantage, in centipawns. */
const BIG_ADVANTAGE = 300;
/** A clean game only counts from this many moves. */
const MIN_MOVES = 20;

/** The four kinds of mistake, plus 'none' for a game with no single heavy mistake. */
export type GapKind = 'loose_piece' | 'tactic' | 'mate' | 'positional' | 'none';

export interface Gap {
  id: StrengthId;
  /** how many were missed (chances, or games) */
  total: number;
  of: number;
  kinds: { kind: GapKind; count: number; ids: string[]; /** for chances: the move that wasted the first one of each game */ moments?: Map<string, number> }[];
}

const gameKind = (p: ProfileGame): GapKind => (p.decisive ? (p.decisive.mistakeType?.key ?? 'positional') : 'none');
const KINDS: GapKind[] = ['loose_piece', 'tactic', 'mate', 'positional', 'none'];

/** The other half of each habit: what was NOT done, split by the kind of mistake, the most common first. */
export function gaps(games: ProfileGame[]): Gap[] {
  const byGame = (id: StrengthId, missed: ProfileGame[], of: number): Gap => ({
    id,
    total: missed.length,
    of,
    kinds: KINDS.map((kind) => {
      const these = missed.filter((p) => gameKind(p) === kind);
      return { kind, count: these.length, ids: these.map((p) => p.id) };
    }),
  });
  const wasted = games.flatMap((p) => (p.wastedList ?? []).map((w) => ({ p, w })));
  const given = games.reduce((s, p) => s + (p.chances?.given ?? 0), 0);
  const strong = games.filter((p) => p.myElo !== undefined && p.opponentElo !== undefined && p.opponentElo - p.myElo >= MUCH_STRONGER);
  const ahead = games.filter((p) => p.peak !== null && p.peak >= BIG_ADVANTAGE);
  const long = games.filter((p) => p.avgLoss !== null && p.moves >= MIN_MOVES);
  const chances: Gap = {
    id: 'chances',
    total: wasted.length,
    of: given,
    kinds: KINDS.map((kind) => {
      const these = wasted.filter(({ w }) => (w.kind ?? 'none') === kind);
      const moments = new Map<string, number>();
      for (const { p, w } of these) if (!moments.has(p.id)) moments.set(p.id, w.ply);
      return { kind, count: these.length, ids: [...moments.keys()], moments };
    }),
  };
  const all = [
    chances,
    byGame('converted', ahead.filter((p) => p.result !== 'win'), ahead.length),
    byGame('clean', long.filter((p) => p.blunders > 0), long.length),
    byGame('stronger', strong.filter((p) => p.result === 'loss'), strong.length),
  ];
  return all
    .filter((g) => g.total > 0)
    .map((g) => ({ ...g, kinds: g.kinds.filter((k) => k.count > 0).sort((a, b) => b.count - a.count) }));
}

export function strengths(games: ProfileGame[]): Strength[] {
  const withChances = games.filter((p) => p.chances && p.chances.given > 0);
  const given = withChances.reduce((s, p) => s + p.chances!.given, 0);
  const taken = withChances.reduce((s, p) => s + p.chances!.given - p.chances!.wasted, 0);
  const strong = games.filter((p) => p.myElo !== undefined && p.opponentElo !== undefined && p.opponentElo - p.myElo >= MUCH_STRONGER);
  const notLost = strong.filter((p) => p.result === 'win' || p.result === 'draw');
  const ahead = games.filter((p) => p.peak !== null && p.peak >= BIG_ADVANTAGE);
  const converted = ahead.filter((p) => p.result === 'win');
  const long = games.filter((p) => p.avgLoss !== null && p.moves >= MIN_MOVES);
  const clean = long.filter((p) => p.blunders === 0);
  const all: Strength[] = [
    { id: 'chances', count: taken, of: given, ids: withChances.filter((p) => p.chances!.given > p.chances!.wasted).map((p) => p.id) },
    { id: 'stronger', count: notLost.length, of: strong.length, ids: notLost.map((p) => p.id) },
    { id: 'converted', count: converted.length, of: ahead.length, ids: converted.map((p) => p.id) },
    { id: 'clean', count: clean.length, of: long.length, ids: clean.map((p) => p.id) },
  ];
  return all.filter((s) => s.count > 0);
}
