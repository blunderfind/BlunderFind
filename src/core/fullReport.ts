import { classify } from './evaluation';
import { moveAccuracy, withPgnLosses, type FullSummary, type Side } from './report';
import type { GameDetail, MoveDetail } from './gameDetail';
import type { ProfileGame } from './profile';

/**
 * The numbers of the "Report" tab: how good the moves were, how the game goes from start to end, month by month,
 * openings, endgames, best and worst games and the mistakes made again in the same position. `gameExtras` takes from
 * one analyzed game what these need (kept in the profile cache); `fullReport` adds up the games on screen.
 */

export type EndingType = 'pawns' | 'rook' | 'minor' | 'rookMinor' | 'queen';
export const ENDING_TYPES: EndingType[] = ['rook', 'rookMinor', 'minor', 'queen', 'pawns'];

/** The game is cut in this many equal slices to see how the accuracy changes from start to end. */
export const SLICES = 10;

export interface GameExtras {
  /** my measured moves: [best, good, inaccuracy, mistake, blunder] */
  quality: [number, number, number, number, number];
  /** moves among the engine's top lines (only with the app's analysis) */
  top?: { hits: number; total: number };
  /** per slice of the game: [sum of accuracy, moves] of me and of the opponent */
  me: [number, number][];
  opponent: [number, number][];
  ending?: EndingType;
  /** my mistakes and blunders: position before the move (without move counters), for the repeated ones */
  spots: { key: string; ply: number; number: string; san: string; blunder: boolean }[];
}

const POINTS: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 };
/** An endgame starts when neither side has more than this in pieces (pawns and king apart). */
const ENDING_MATERIAL = 13;

export function endingType(fen: string): EndingType | undefined {
  const board = fen.split(' ')[0] ?? '';
  let white = 0;
  let black = 0;
  for (const c of board) {
    const p = POINTS[c.toLowerCase()];
    if (!p) continue;
    if (c === c.toLowerCase()) black += p;
    else white += p;
  }
  if (white > ENDING_MATERIAL || black > ENDING_MATERIAL) return undefined;
  if (/q/i.test(board)) return 'queen';
  const rook = /r/i.test(board);
  const minor = /[bn]/i.test(board);
  return rook ? (minor ? 'rookMinor' : 'rook') : minor ? 'minor' : 'pawns';
}

export function gameExtras(detail: GameDetail, r: FullSummary): GameExtras | undefined {
  if (!r.me) return undefined;
  const me: Side = r.me;
  const d = r.source === 'pgn' ? withPgnLosses(detail) : detail;
  const extras: GameExtras = {
    quality: [0, 0, 0, 0, 0],
    me: Array.from({ length: SLICES }, () => [0, 0] as [number, number]),
    opponent: Array.from({ length: SLICES }, () => [0, 0] as [number, number]),
    spots: [],
  };
  let hits = 0;
  let ranked = 0;
  d.moves.forEach((m: MoveDetail, i) => {
    if (!extras.ending) {
      const e = endingType(m.fen);
      if (e) extras.ending = e;
    }
    if (m.loss === undefined) return;
    const slice = Math.min(SLICES - 1, Math.floor((i / d.moves.length) * SLICES));
    const cell = (m.side === me ? extras.me : extras.opponent)[slice]!;
    cell[0] += moveAccuracy(m, m.side);
    cell[1]++;
    if (m.side !== me) return;
    const nag = classify(m.loss);
    if (nag === 4) extras.quality[4]++;
    else if (nag === 2) extras.quality[3]++;
    else if (nag === 6) extras.quality[2]++;
    else if (m.rank === 1 || m.loss === 0) extras.quality[0]++;
    else extras.quality[1]++;
    if (r.topNDisponivel) {
      ranked++;
      if (m.rank !== undefined && m.rank <= r.topN) hits++;
    }
    if (nag === 4 || nag === 2) {
      const before = i === 0 ? d.initialFen : d.moves[i - 1]!.fen;
      extras.spots.push({
        key: before.split(' ').slice(0, 4).join(' '),
        ply: m.ply,
        number: `${m.number}${m.side === 'white' ? '.' : '...'}`,
        san: m.san,
        blunder: nag === 4,
      });
    }
  });
  for (const cells of [extras.me, extras.opponent]) for (const c of cells) c[0] = Math.round(c[0]);
  if (ranked) extras.top = { hits, total: ranked };
  return extras;
}

/* ---------- adding up ---------- */

/** Openings and positions with fewer games than this say nothing. */
export const MIN_OPENING_GAMES = 10;
/** Best and worst games: shorter ones are left out (a 6-move mate is not a "best game"). */
export const MIN_GAME_MOVES = 15;
/** No table of the tab is longer than this. */
export const MAX_ROWS = 10;
/** Accuracy bars, in points. */
export const ACCURACY_STEP = 5;

export interface OpeningAccuracy {
  name: string;
  color: Side;
  games: number;
  accuracy: number;
  ids: string[];
}

export interface RepeatedSpot {
  number: string;
  san: string;
  color: Side;
  games: number;
  blunders: number;
  /** the latest game where it happened, and the half-move */
  id: string;
  ply: number;
  ids: string[];
}

export interface FullReport {
  games: number;
  /** games that have the per-move numbers */
  measured: number;
  quality: number[];
  moves: number;
  bestPct: number | null;
  topPct: number | null;
  blunderPct: number | null;
  /** how many games fall in each accuracy bar (0-5, 5-10, ..., 95-100) */
  histogram: number[];
  duration: { me: (number | null)[]; opponent: (number | null)[] };
  months: { month: string; games: number; accuracy: number | null; bestPct: number | null; blunderPct: number | null; phaseLoss: (number | null)[] }[];
  openings: { most: OpeningAccuracy[]; best: OpeningAccuracy[]; worst: OpeningAccuracy[] };
  endings: { type: EndingType; games: number; wins: number; draws: number; losses: number; accuracy: number | null; ids: string[] }[];
  bestGames: ProfileGame[];
  worstGames: ProfileGame[];
  repeated: RepeatedSpot[];
  /** how many positions had the same mistake in two games or more (the list shows only the first ones) */
  repeatedTotal: number;
}

const average = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (x: number | null): number | null => (x === null ? null : Math.round(x * 10) / 10);
const share = (part: number, total: number): number | null => (total ? round1((part / total) * 100) : null);
const known = (xs: (number | null | undefined)[]): number[] => xs.filter((x): x is number => x !== null && x !== undefined);

function qualityOf(ps: ProfileGame[]): number[] {
  const q = [0, 0, 0, 0, 0];
  for (const p of ps) p.extras?.quality.forEach((n, i) => (q[i] = q[i]! + n));
  return q;
}

function durationOf(ps: ProfileGame[], who: 'me' | 'opponent'): (number | null)[] {
  return Array.from({ length: SLICES }, (_, i) => {
    let sum = 0;
    let n = 0;
    for (const p of ps) {
      const c = p.extras?.[who][i];
      if (!c) continue;
      sum += c[0];
      n += c[1];
    }
    return n ? round1(sum / n) : null;
  });
}

function openingsOf(ps: ProfileGame[]): FullReport['openings'] {
  const groups = new Map<string, ProfileGame[]>();
  for (const p of ps) {
    const key = `${p.color}|${p.opening}`;
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }
  const all = [...groups.values()].flatMap((list) => {
    const accuracy = round1(average(known(list.map((p) => p.accuracy))));
    return accuracy === null || list.length < MIN_OPENING_GAMES
      ? []
      : [{ name: list[0]!.opening, color: list[0]!.color, games: list.length, accuracy, ids: list.map((p) => p.id) }];
  });
  const by = [...all].sort((a, b) => b.accuracy - a.accuracy);
  // with few openings, the same one must not show up as best and as worst
  const n = Math.min(3, Math.floor(by.length / 2));
  return { most: [...all].sort((a, b) => b.games - a.games).slice(0, 5), best: by.slice(0, n), worst: n ? by.slice(-n).reverse() : [] };
}

function repeatedOf(ps: ProfileGame[]): { list: RepeatedSpot[]; total: number } {
  const map = new Map<string, { game: ProfileGame; spot: GameExtras['spots'][number] }[]>();
  for (const game of ps) {
    const seen = new Set<string>();
    for (const spot of game.extras?.spots ?? []) {
      const key = `${game.color}|${spot.key}|${spot.san}`;
      if (seen.has(key)) continue; // a repetition inside one game is not "the same mistake again"
      seen.add(key);
      const list = map.get(key);
      if (list) list.push({ game, spot });
      else map.set(key, [{ game, spot }]);
    }
  }
  const all = [...map.values()]
    .filter((hits) => hits.length >= 2)
    .map((hits) => {
      const last = hits.reduce((a, b) => (b.game.date > a.game.date ? b : a));
      return {
        number: last.spot.number,
        san: last.spot.san,
        color: last.game.color,
        games: hits.length,
        blunders: hits.filter((h) => h.spot.blunder).length,
        id: last.game.id,
        ply: last.spot.ply,
        ids: hits.map((h) => h.game.id),
      };
    })
    .sort((a, b) => b.games - a.games || b.blunders - a.blunders);
  return { list: all.slice(0, MAX_ROWS), total: all.length };
}

export function fullReport(ps: ProfileGame[]): FullReport {
  const quality = qualityOf(ps);
  const moves = quality.reduce((a, b) => a + b, 0);
  let hits = 0;
  let ranked = 0;
  for (const p of ps) {
    hits += p.extras?.top?.hits ?? 0;
    ranked += p.extras?.top?.total ?? 0;
  }
  const bars = 100 / ACCURACY_STEP;
  const histogram = Array<number>(bars).fill(0);
  for (const a of known(ps.map((p) => p.accuracy))) {
    const i = Math.max(0, Math.min(bars - 1, Math.floor(a / ACCURACY_STEP)));
    histogram[i] = histogram[i]! + 1;
  }
  const byMonth = new Map<string, ProfileGame[]>();
  for (const p of ps) {
    const m = /^(\d{4})\.(\d{2})/.exec(p.date);
    if (!m) continue;
    const key = `${m[1]}-${m[2]}`;
    const list = byMonth.get(key);
    if (list) list.push(p);
    else byMonth.set(key, [p]);
  }
  const months = [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, list]) => {
      const q = qualityOf(list);
      const total = q.reduce((a, b) => a + b, 0);
      return {
        month,
        games: list.length,
        accuracy: round1(average(known(list.map((p) => p.accuracy)))),
        bestPct: share(q[0]!, total),
        blunderPct: share(q[4]!, total),
        phaseLoss: [0, 1, 2, 3].map((i) => {
          const x = average(known(list.map((p) => p.phases[i]?.avgLoss)));
          return x === null ? null : Math.round(x);
        }),
      };
    });
  const endings = ENDING_TYPES.flatMap((type) => {
    const list = ps.filter((p) => p.extras?.ending === type);
    if (!list.length) return [];
    return [{
      type,
      games: list.length,
      wins: list.filter((p) => p.result === 'win').length,
      draws: list.filter((p) => p.result === 'draw').length,
      losses: list.filter((p) => p.result === 'loss').length,
      accuracy: round1(average(known(list.map((p) => p.accuracy)))),
      ids: list.map((p) => p.id),
    }];
  });
  const long = ps.filter((p) => p.accuracy !== null && p.moves >= MIN_GAME_MOVES).sort((a, b) => b.accuracy! - a.accuracy!);
  const repeated = repeatedOf(ps);
  return {
    games: ps.length,
    measured: ps.filter((p) => p.extras).length,
    quality,
    moves,
    bestPct: share(quality[0]!, moves),
    topPct: share(hits, ranked),
    blunderPct: share(quality[4]!, moves),
    histogram,
    duration: { me: durationOf(ps, 'me'), opponent: durationOf(ps, 'opponent') },
    months,
    openings: openingsOf(ps),
    endings,
    bestGames: long.slice(0, 5),
    worstGames: long.slice(-5).reverse(),
    repeated: repeated.list,
    repeatedTotal: repeated.total,
  };
}
