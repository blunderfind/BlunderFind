import { describe, expect, it } from 'vitest';
import { applyAnalysis, analyzeGame, continueLine } from '../src/core/analysis';
import { detailGame } from '../src/core/gameDetail';
import { discover } from '../src/core/engines';

/**
 * Analysis with a real engine. It only runs if you point to the folder:
 * BLUNDERFIND_ENGINES=D:\Engines npm test
 */
const pasta = process.env['BLUNDERFIND_ENGINES'];

describe.skipIf(!pasta)('análise com engine real', () => {
  it('analisa o mate do pastor e reconhece o erro das pretas e o mate final', async () => {
    const { engines: motores } = await discover(pasta!);
    const stockfish = motores.find((m) => m.family === 'stockfish');
    expect(stockfish, 'nenhum Stockfish na pasta').toBeDefined();

    const d = detailGame('[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    const progresso: number[] = [];
    const a = await analyzeGame(stockfish!, d, { limit: { depth: 10 }, multipv: 3 }, (f) => progresso.push(f));

    expect(a.positions).toHaveLength(d.moves.length + 1);
    expect(progresso.at(-1)).toBe(d.moves.length + 1);
    expect(a.positions.at(-1)?.terminal).toBe('mate');
    expect(a.positions[0]?.lines.length).toBeGreaterThan(1); // MultiPV 3 returned more than one line

    const r = applyAnalysis(d, a);
    const nf6 = r.moves[5]!; // 3...Nf6?? permite Qxf7#
    console.log(`\n3...Nf6 perda=${nf6.loss} nags=${nf6.nags} melhor=${nf6.best}`);
    console.log(`comentário: ${nf6.comment}`);
    expect(nf6.loss).toBeGreaterThanOrEqual(300);
    expect(nf6.nags).toEqual([4]);
    expect(r.moves[6]?.loss).toBe(0); // Qxf7# is the best move
    expect(r.moves[6]?.evaluation).toMatchObject({ end: 'mate', mate: 1 });
  }, 120_000);
});

describe.skipIf(!pasta)('continuação com engine real', () => {
  it('traz a resposta do adversário e os meus lances na posição seguinte', async () => {
    const { engines: motores } = await discover(pasta!);
    const stockfish = motores.find((m) => m.family === 'stockfish')!;
    const op = { limit: { depth: 10 }, multipv: 3 };
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const r = await continueLine(stockfish, start, 'e2e4', op);
    expect(r.reply?.san).toBeTruthy();
    expect(r.fen?.split(' ')[1]).toBe('w');
    expect(r.alternatives.length).toBeGreaterThan(1);
    // um lance que já dá mate encerra a linha
    const mate = await continueLine(stockfish, 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7', op);
    expect(mate).toEqual({ alternatives: [] });
  }, 60_000);
});
