import { describe, expect, it } from 'vitest';
import { captureTraps, quietThreat } from '../src/core/threat';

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

describe('a capture that also traps a piece', () => {
  // the user's game: 7...Bb4 leaves g7 without its defender, and after 8.Bxg7 the rook on h8 is lost
  const fen = 'r1b1kbnr/pppp1ppp/8/8/3B4/2N5/PPP1PPPP/R3KB1R b KQkq - 0 7';

  it('names the piece that cannot be saved', () => {
    expect(captureTraps(fen, 'f8b4', 'd4g7')).toEqual({ piece: 'r', square: 'h8' });
  });

  it('says nothing when the piece has somewhere to go', () => {
    // same position without the knight on g8: the rook escapes there
    expect(captureTraps('r1b1kb1r/pppp1ppp/8/8/3B4/2N5/PPP1PPPP/R3KB1R b KQkq - 0 7', 'f8b4', 'd4g7')).toBeUndefined();
  });

  it('says nothing when the reply does not capture', () => {
    expect(captureTraps(fen, 'f8b4', 'e1c1')).toBeUndefined();
  });
});
