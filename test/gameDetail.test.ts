import { mensagemEm } from './message';
import { describe, expect, it } from 'vitest';
import { detailGame, parseMoves } from '../src/core/gameDetail';

describe('lerLances', () => {
  it('junta comentário e símbolo ao lance anterior', () => {
    const t = parseMoves('1. e4 { [%eval 0.2] } e5! $6 { bom } 2. Nf3 *');
    expect(t.map((x) => x.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(t[0]?.comment).toBe('[%eval 0.2]');
    expect(t[1]?.nags).toEqual([1, 6]);
    expect(t[1]?.comment).toBe('bom');
  });

  it('entende "12..." e números colados no lance', () => {
    expect(parseMoves('1.e4 1... e5 2.Nf3 2... Nc6').map((x) => x.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('pula variantes, inclusive com comentários e parênteses dentro', () => {
    const t = parseMoves('1. e4 e5 (1... c5 { siciliana (boa) } 2. Nf3) 2. Nf3 Nc6 1-0');
    expect(t.map((x) => x.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('aceita comentário de fim de linha', () => {
    const t = parseMoves('1. e4 ; abertura do rei\n e5');
    expect(t[0]?.comment).toBe('abertura do rei');
  });
});

describe('detalharPartida', () => {
  const PGN = `[White "A"]
[Black "B"]
[Result "1-0"]
[ChessLogTop3 "me:1/7,op:4/7;x"]

1. e4 { [%eval 0.20] } e5 { [%eval 0.30] } 2. Qh5 { [%eval 0.1] } Nc6 { [%eval -0.2] } 3. Bc4 Nf6 $2 { Erro. [%eval #3] } 4. Qxf7# { [%eval #1] } 1-0`;

  it('reconstrói posições, avaliações e comentários', () => {
    const d = detailGame(PGN);
    expect(d.moves).toHaveLength(7);
    expect(d.moves[0]).toMatchObject({ ply: 1, san: 'e4', uci: 'e2e4', evaluation: { cp: 20 } });
    expect(d.moves[0]?.fen).toContain('4P3');
    expect(d.moves[5]).toMatchObject({ san: 'Nf6', nags: [2], comment: 'Erro.', evaluation: { mate: 3 } });
    expect(d.moves[6]?.san).toBe('Qxf7#');
  });

  it('não depende de etiquetas personalizadas', () => {
    expect(detailGame(PGN).headers['ChessLogTop3']).toContain('me:1/7');
  });

  it('avisa onde está o lance ilegal', () => {
    const falha = () => detailGame('[White "A"]\n\n1. e4 e4 *');
    expect(mensagemEm(falha)).toMatch(/ilegal: e4/);
    expect(mensagemEm(falha, 'en')).toMatch(/illegal move: e4/);
  });

  it('numera os lances pela posição de partida (começando pelas pretas no lance 10)', () => {
    const fen = 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2N1PN2/PP2BPPP/R1BQ1RK1 b - - 3 10';
    const d = detailGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n10... Bd7 11. b3 Rc8 *`);
    expect(d.moves.map((l) => [l.number, l.side, l.san])).toEqual([
      [10, 'black', 'Bd7'],
      [11, 'white', 'b3'],
      [11, 'black', 'Rc8'],
    ]);
  });

  it('partida normal: numeração e lados desde o começo', () => {
    const d = detailGame('[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Nf3 *');
    expect(d.moves.map((l) => [l.number, l.side])).toEqual([[1, 'white'], [1, 'black'], [2, 'white']]);
  });

  it('guarda promoção no lance em notação UCI', () => {
    const d = detailGame('[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8=Q+ Kg7 *');
    expect(d.moves[0]?.uci).toBe('a7a8q');
  });
});
