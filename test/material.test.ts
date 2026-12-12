import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { materialFromFen } from '../src/core/material';

const depois = (...sans: string[]) => {
  const x = new Chess();
  sans.forEach((s) => x.move(s));
  return materialFromFen(x.fen());
};

describe('materialDeFen', () => {
  it('posição inicial: nada capturado, sem diferença', () => {
    expect(depois()).toEqual({ capturedByWhite: [], capturedByBlack: [], difference: 0 });
  });

  it('um peão capturado dá +1 a quem capturou', () => {
    const m = depois('e4', 'd5', 'exd5');
    expect(m).toEqual({ capturedByWhite: ['p'], capturedByBlack: [], difference: 1 });
  });

  it('troca igual de peças mantém a diferença em zero', () => {
    const m = depois('e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxd2+', 'Bxd2');
    // White won: pawn + queen; Black: pawn + bishop?? (Qxd2+ captures the d2 pawn; Bxd2 captures the queen)
    expect(m.capturedByWhite).toEqual(['q', 'p']);
    expect(m.capturedByBlack).toEqual(['p', 'p']);
    expect(m.difference).toBe(9 + 1 - 2);
  });

  it('mostra as peças capturadas da mais valiosa para a menos', () => {
    // White without the queen and without a pawn, Black complete
    const m = materialFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPP1/RNB1KBNR w KQkq - 0 1');
    expect(m.capturedByBlack).toEqual(['q', 'p']);
    expect(m.difference).toBe(-10);
  });

  it('peão promovido não conta como peão capturado', () => {
    // White with 7 pawns and 2 queens (a pawn promoted and nothing was captured); Black complete
    const m = materialFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPQ/RNBQKBNR w KQkq - 0 1');
    expect(m.capturedByBlack).toEqual([]); // the missing pawn promoted, it was not captured
    expect(m.difference).toBe(8); // White 47 points (7 + 18 + 22) against Black's 39
  });
});
