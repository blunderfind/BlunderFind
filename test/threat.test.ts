import { describe, expect, it } from 'vitest';
import { quietThreat } from '../src/core/threat';

describe('quiet reply that attacks a piece', () => {
  // from a real game: 17...g6 18.g4 traps the bishop on f5 (g6 was its retreat)
  const fen = 'r4b1r/pp1k1pp1/3p3p/3P1b2/3p4/1P1P3P/P1PB2P1/4RRK1 b - - 2 17';

  it('sees the trapped bishop and that the move itself took the retreat', () => {
    expect(quietThreat(fen, 'g7g6', 'g2g4')).toEqual({ reply: 'g4', piece: 'b', square: 'f5', trapped: true, blockedByMe: true });
  });

  it('says nothing when the reply attacks no piece', () => {
    expect(quietThreat(fen, 'g7g6', 'a2a3')).toBeUndefined();
  });
});
