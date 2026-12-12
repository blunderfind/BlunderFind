import { describe, expect, it } from 'vitest';
import { hintFor } from '../src/core/hint';
import { detailGame, type GameDetail } from '../src/core/gameDetail';

// the real game the two questions came from
const game = detailGame(
  '1. e4 c5 2. b3 Nc6 3. Nc3 e5 4. f3 d6 5. d3 Nf6 6. f4 exf4 7. Bxf4 h6 8. Nf3 Nd4 9. Nxd4 cxd4 10. Nd5 Nxd5 11. exd5 Qe7+ 12. Be2 Bg4 13. O-O Qxe2 14. Qe1 Qxe1 15. Raxe1+ Kd7 16. h3 Bf5 17. Bd2 g6 *',
);
const withAnalysis = (ply: number, extra: object): GameDetail => ({ ...game, moves: game.moves.map((m) => (m.ply === ply ? { ...m, ...extra } : m)) });

describe('hint of annotate-first mode', () => {
  it('asks which piece should take (13...Qxe2, Bxe2 was better)', () => {
    expect(hintFor(withAnalysis(26, { loss: 500, bestUci: 'g4e2', refutationUci: 'd1e1' }), 26)).toBe('hint.which_piece');
  });

  it('asks about the escape square (17...g6 18.g4)', () => {
    expect(hintFor(withAnalysis(34, { loss: 400, bestUci: 'f5g6', refutationUci: 'g2g4' }), 34)).toBe('hint.escape');
  });

  it('keeps the general questions for a move that lost little', () => {
    expect(hintFor(withAnalysis(34, { loss: 20, refutationUci: 'g2g4' }), 34)).toBe('hint.general');
    expect(hintFor(game, 1)).toBe('hint.general');
  });
});
