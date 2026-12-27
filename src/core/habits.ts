/**
 * "Your habits": set-ups the user repeats in the first moves, and how the games with and without them ended. It counts
 * what was on the board, whatever the move order; no engine involved.
 */
import { Chess, type Square } from './chess';
import type { Side, SideResult } from './report';

export const HABITS = ['knight', 'centreC', 'centreD', 'fork', 'fianchetto'] as const;
export type Habit = (typeof HABITS)[number];

/** A game counts only if it got this far (10 moves each), so that all games are comparable. */
const MIN_PLIES = 20;
/** Pawn set-ups count if they stood on the board at some point of the first 12 moves. */
const LAST_PLY = 24;

interface Place { square: Square; piece: 'p' | 'b' }

/** The squares of each habit, from White's side of the board (Black is the mirror). */
const PLACES: Record<Exclude<Habit, 'knight'>, Place[]> = {
  fork: [{ square: 'c4', piece: 'p' }, { square: 'e4', piece: 'p' }],
  centreC: [{ square: 'c4', piece: 'p' }, { square: 'd4', piece: 'p' }],
  centreD: [{ square: 'd4', piece: 'p' }, { square: 'e4', piece: 'p' }],
  fianchetto: [{ square: 'g3', piece: 'p' }, { square: 'g2', piece: 'b' }],
};

export function mirrored(square: string, side: Side): Square {
  return (side === 'white' ? square : `${square[0]}${9 - Number(square[1])}`) as Square;
}

/** The squares that name a habit, for the side that played it. */
export function habitSquares(habit: Habit, side: Side): Square[] {
  return habit === 'knight' ? [mirrored('g1', side)] : PLACES[habit].map((p) => mirrored(p.square, side));
}

/**
 * The habits of one game. `fens` are the positions after each half-move. Undefined when the game is too short to tell.
 */
export function gameHabits(fens: string[], side: Side): Habit[] | undefined {
  if (fens.length < MIN_PLIES) return undefined;
  const colour = side === 'white' ? 'w' : 'b';
  const found = new Set<Habit>();
  const board = new Chess();
  // after the side's own 10th move
  const tenth = side === 'white' ? MIN_PLIES - 2 : MIN_PLIES - 1;
  for (let ply = 0; ply < Math.min(fens.length, LAST_PLY); ply++) {
    board.load(fens[ply]!, { skipValidation: true });
    const has = (square: Square, piece: string): boolean => {
      const there = board.get(square);
      return Boolean(there) && there!.type === piece && there!.color === colour;
    };
    for (const habit of Object.keys(PLACES) as (keyof typeof PLACES)[]) {
      if (PLACES[habit].every((p) => has(mirrored(p.square, side), p.piece))) found.add(habit);
    }
    if (ply === tenth && has(mirrored('g1', side), 'n')) found.add('knight');
  }
  return HABITS.filter((h) => found.has(h));
}

/** The threat is counted while it can still matter to the opening: the first 20 moves. */
const FORK_LAST_PLY = 40;

/**
 * The half-move (counted from 0) at which an opponent's knight first gave check while also attacking a rook of `side`,
 * in the first 20 moves. Undefined when it never happened.
 */
export function knightForkPly(fens: string[], side: Side): number | undefined {
  const colour = side === 'white' ? 'w' : 'b';
  const enemy = side === 'white' ? 'b' : 'w';
  const board = new Chess();
  // the positions right after the opponent's moves
  for (let ply = side === 'white' ? 1 : 0; ply < Math.min(fens.length, FORK_LAST_PLY); ply += 2) {
    board.load(fens[ply]!, { skipValidation: true });
    const own = board.board().flat().filter((x) => x && x.color === colour);
    const king = own.find((x) => x!.type === 'k');
    if (!king) continue;
    const knights = board.attackers(king.square, enemy).filter((sq) => board.get(sq)?.type === 'n');
    if (own.some((x) => x!.type === 'r' && board.attackers(x!.square, enemy).some((sq) => knights.includes(sq)))) return ply;
  }
  return undefined;
}

/**
 * The half-move (counted from 1) on which the king's knight first left its square. Null when it never did (it stayed, or
 * was taken there).
 */
export function knightLeftPly(fens: string[], side: Side): number | null {
  const square = mirrored('g1', side);
  const colour = side === 'white' ? 'w' : 'b';
  const board = new Chess();
  for (let i = 0; i < fens.length; i++) {
    board.load(fens[i]!, { skipValidation: true });
    const there = board.get(square);
    if (!there) return i + 1;
    if (there.type !== 'n' || there.color !== colour) return null;
  }
  return null;
}

export interface HabitRow {
  habit: Habit;
  color: Side;
  /** games with the habit, of `total` long enough games with that colour */
  games: number;
  total: number;
  scoreWith: number;
  scoreWithout: number;
  /** false while the difference is small enough to be chance */
  clear: boolean;
  /** what else was different, as [with it, without it]; null when the games have no evaluation */
  changes: { opening: Pair | null; middle: Pair | null; early: Pair };
  /** true when it all points against the habit: worth trying a run of games without it */
  tryWithout: boolean;
  /** knight row only: games with the knight at home in which the opponent's knight checked and attacked a rook */
  forked?: number;
}

type Pair = [number, number];

export interface HabitGame {
  color: Side;
  result: SideResult;
  habits?: Habit[];
  /** average loss in moves 1–10, 11–20, … */
  phases?: { avgLoss: number | null }[];
  decisive?: { ply: number };
  /** an opponent's knight checked the king and attacked a rook in the first 20 moves */
  forked?: boolean;
}

/** A difference below this (centipawns, or points of percentage) is not worth calling a direction. */
const NOTICEABLE = 2;

function averageLoss(games: HabitGame[], phase: number): number | null {
  const values = games.map((g) => g.phases?.[phase]?.avgLoss).filter((v): v is number => typeof v === 'number');
  return values.length ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : null;
}

/** Percentage of games whose heaviest mistake came by move 20. */
function earlyMistakes(games: HabitGame[]): number {
  return Math.round((games.filter((g) => g.decisive && g.decisive.ply <= 40).length / games.length) * 100);
}

function pairOf(a: number | null, b: number | null): Pair | null {
  return a === null || b === null ? null : [a, b];
}

/** Fewer games than this on either side and there is no row: nothing to compare. */
const MIN_GROUP = 20;

export function habitRows(games: HabitGame[]): HabitRow[] {
  const rows: HabitRow[] = [];
  const points = (r: SideResult): number => (r === 'win' ? 1 : r === 'draw' ? 0.5 : 0);
  for (const color of ['white', 'black'] as const) {
    const all = games.filter((g) => g.color === color && g.habits && g.result !== 'unknown');
    for (const habit of HABITS) {
      const withIt = all.filter((g) => g.habits!.includes(habit));
      const others = all.filter((g) => !g.habits!.includes(habit));
      const without = others.length;
      if (withIt.length < MIN_GROUP || without < MIN_GROUP) continue;
      const a = withIt.reduce((s, g) => s + points(g.result), 0) / withIt.length;
      const b = (all.reduce((s, g) => s + points(g.result), 0) - a * withIt.length) / without;
      // two standard errors of the difference between the two averages
      const margin = 2 * Math.sqrt((a * (1 - a)) / withIt.length + (b * (1 - b)) / without);
      const clear = Math.abs(a - b) > margin;
      const changes = {
        opening: pairOf(averageLoss(withIt, 0), averageLoss(others, 0)),
        middle: pairOf(averageLoss(withIt, 1), averageLoss(others, 1)),
        early: [earlyMistakes(withIt), earlyMistakes(others)] as Pair,
      };
      const allWorse = [changes.opening, changes.middle, changes.early].every((p) => p !== null && p[0] - p[1] >= NOTICEABLE);
      const tryWithout = (clear && a < b) || (allWorse && a < b);
      const forked = habit === 'knight' ? { forked: withIt.filter((g) => g.forked).length } : {};
      rows.push({ habit, color, games: withIt.length, total: all.length, scoreWith: Math.round(a * 100), scoreWithout: Math.round(b * 100), clear, changes, tryWithout, ...forked });
    }
  }
  return rows.sort((x, y) => (x.color === y.color ? y.games / y.total - x.games / x.total : x.color === 'white' ? -1 : 1));
}
