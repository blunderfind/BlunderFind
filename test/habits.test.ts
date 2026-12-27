import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { gameHabits, habitRows, habitSquares, type Habit, knightForkPly, knightLeftPly } from '../src/core/habits';

const fens = (moves: string): string[] => {
  const board = new Chess();
  return moves.split(' ').map((m) => (board.move(m), board.fen()));
};

describe('habits', () => {
  const game = fens('e4 c5 c4 Nc6 Nc3 d6 d3 e5 g3 Be7 Bg2 Bg4 f3 Be6 h3 h6 a3 a6 b3 b6 Rb1 Rb8');

  it('finds the pawn set-up and the knight kept at home, for each colour', () => {
    expect(gameHabits(game, 'black')).toEqual(['knight', 'fork']);
    expect(gameHabits(game, 'white')).toEqual(['knight', 'fork', 'fianchetto']);
    expect(habitSquares('fork', 'black')).toEqual(['c5', 'e5']);
    expect(habitSquares('knight', 'white')).toEqual(['g1']);
  });

  it('leaves short games out', () => {
    expect(gameHabits(game.slice(0, 19), 'black')).toBeUndefined();
  });

  it('compares with and without, and says when it may be chance', () => {
    const make = (n: number, habits: Habit[], wins: number) =>
      Array.from({ length: n }, (_, i) => ({ color: 'black' as const, result: i < wins ? ('win' as const) : ('loss' as const), habits }));
    const [close] = habitRows([...make(30, ['fork'], 8), ...make(30, [], 6)]);
    expect(close).toMatchObject({ habit: 'fork', games: 30, total: 60, scoreWith: 27, scoreWithout: 20, clear: false });
    const [far] = habitRows([...make(100, ['fork'], 60), ...make(100, [], 20)]);
    expect(far!.clear).toBe(true);
    expect(habitRows(make(30, ['fork'], 5))).toEqual([]);
  });

  it('finds the knight that checks the king and attacks a rook', () => {
    const quiet = '4k3/8/8/8/1n6/8/8/R3K3 w - - 0 1';
    const fork = '4k3/8/8/8/8/8/2n5/R3K3 w - - 0 1';
    expect(knightForkPly([quiet, quiet, quiet, fork], 'white')).toBe(3);
    expect(knightForkPly([quiet, quiet], 'white')).toBeUndefined();
    // a check that leaves the rooks alone does not count
    expect(knightForkPly([quiet, '4k3/8/8/8/8/3n4/8/4K2R w - - 0 1'], 'white')).toBeUndefined();
  });

  it("tells when the king's knight left home", () => {
    const home = '4k3/8/8/8/8/8/8/4K1N1 w - - 0 1';
    const out = '4k3/8/8/8/8/5N2/8/4K3 w - - 0 1';
    const taken = '4k3/8/8/8/8/8/8/4K1r1 w - - 0 1';
    expect(knightLeftPly([home, home, out], 'white')).toBe(3);
    expect(knightLeftPly([home, home], 'white')).toBeNull();
    expect(knightLeftPly([home, taken, out], 'white')).toBeNull();
  });

  it('says what changes, and suggests a run without it only when everything points against', () => {
    const make = (habits: Habit[], wins: number, loss: number, ply: number) =>
      Array.from({ length: 40 }, (_, i) => ({ color: 'white' as const, result: i < wins ? ('win' as const) : ('loss' as const), habits, phases: [{ avgLoss: loss }, { avgLoss: loss + 20 }], decisive: { ply: i < ply ? 30 : 60 } }));
    const [worse] = habitRows([...make(['knight'], 8, 42, 28), ...make([], 10, 37, 24)]);
    expect(worse!.changes).toEqual({ opening: [42, 37], middle: [62, 57], early: [70, 60] });
    expect(worse!.tryWithout).toBe(true);
    const [mixed] = habitRows([...make(['knight'], 8, 36, 28), ...make([], 10, 37, 24)]);
    expect(mixed!.tryWithout).toBe(false);
  });
});
