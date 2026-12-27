import { describe, expect, it } from 'vitest';
import { forcingPart } from '../src/core/analysis';

const FEN = 'r1b1kb1r/8/1p1p3p/p1p5/P1PpR3/1N1pqP2/1P2B3/R2QK3 b Qkq - 1 21';

describe('the forced part of a line', () => {
  it('stops when the captures and checks stop', () => {
    expect(forcingPart(FEN, ['e3e4', 'f3e4', 'd3e2', 'd1e2', 'a8a7', 'e4e5']).moves).toEqual(['Qxe4', 'fxe4', 'dxe2', 'Qxe2']);
  });

  it('keeps the reply even when nothing is forced, and stops at a move that cannot be played', () => {
    expect(forcingPart(FEN, ['e8d8', 'e1f1', 'd8e8']).moves).toEqual(['Kd8', 'Kf1']);
  });
});
