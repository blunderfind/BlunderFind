import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { parseVariationText } from '../src/core/variationText';

/** Euwe - Alekhine 1937 (game 25) after 10...d4, White to play the 11th move. */
const PGN = '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. e3 O-O 5. Ne2 d5 6. a3 Be7 7. cxd5 exd5 8. Ng3 c5 9. dxc5 Bxc5 10. b4 d4';

function posicao(): Chess {
  const g = new Chess();
  g.loadPgn(PGN);
  return g;
}

describe('variante escrita em texto, jogada a partir da posição', () => {
  it('pula as palavras e segue os lances', () => {
    const g = new Chess();
    const r = parseVariationText('A splendid blow. 1. e4 e5 does not work after 2. Nf3 Nc6 then 3. Bb5!', g);
    expect(r.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    expect(r.stoppedAt).toBeUndefined();
  });

  it('traduz os sinais que o PDF deixa no lugar das figuras (cavalo e bispo)', () => {
    const g = posicao();
    // as copied from the book's PDF: ll:\ = knight, .t = bishop
    const r = parseVariationText('11 ll:\\ce4 does not work after 11. .. ll:\\xe4 12 ll:\\xe4 .t b6.', g);
    expect(r.moves.map((m) => m.san)).toEqual(['Nce4', 'Nxe4', 'Nxe4', 'Bb6']);
    expect(r.stoppedAt).toBeUndefined();
  });

  it('a segunda variante do livro: dama, rei e bispo em sinais do PDF', () => {
    const g = posicao();
    // the text as copied from the PDF (queen "'i!f", king "r;!i>", bishop ".i.", knight "ll:\")
    const texto = "If White had relied on 11 ll:\\a4 ?, then he had to face rude realities - 1 l. .. dxe3 12 'i!fxd8? loses quickly to 12 ... exf2+ 13 r;!i>e2 .i.g4+.";
    const r = parseVariationText(texto, g);
    expect(r.moves.map((m) => m.san)).toEqual(['Na4', 'dxe3', 'Qxd8', 'exf2+', 'Ke2', 'Bg4+']);
    expect(r.stoppedAt).toBeUndefined();
  });

  it('para no primeiro lance ilegal e diz qual foi', () => {
    const g = new Chess();
    const r = parseVariationText('1. e4 e5 2. Qh8 Nc6', g);
    expect(r.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(r.stoppedAt).toBe('Qh8');
  });

  it('lê figuras e roque com zeros', () => {
    const g = new Chess();
    const r = parseVariationText('1.e4 e5 2.♘f3 ♘c6 3.♗c4 ♗c5 4.0-0 ♘f6', g);
    expect(r.moves).toHaveLength(8);
  });

  it('o jogo da posição real: continua de onde está', () => {
    const g = posicao();
    const r = parseVariationText('11 Nce4 Bxe4 12 Nxe4', g);
    expect(r.moves.length).toBeGreaterThan(0);
  });
});
