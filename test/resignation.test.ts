import { describe, expect, it } from 'vitest';
import { applyAnalysis, type SavedAnalysis } from '../src/core/analysis';
import { resignationOf } from '../src/core/resignation';
import { detailGame } from '../src/core/gameDetail';
import { createTranslator, say, type Language } from '../src/core/i18n';
import { questionsForMove } from '../src/core/questions';

/** 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6: White to move; whoever loses "resigns" here. */
const pgn = (cabecalhos: string[], lances = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'): string =>
  ['[White "Eu"]', '[Black "Rival"]', ...cabecalhos, '', `${lances} 0-1`].join('\n');
const NORMAL = ['[Result "0-1"]', '[Termination "Normal"]'];
const uci = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'];

const analise = (cpFinal: number | undefined, mateFinal?: number): SavedAnalysis => ({
  version: 1,
  engineId: 'sf',
  engineName: 'Stockfish',
  limit: { depth: 14 },
  multipv: 1,
  createdAt: '',
  positions: [
    ...uci.map((m, i) => ({ lines: [{ uci: m, cp: i % 2 === 0 ? 20 : -20 }] })),
    // the final position: White (who resigns) to move, the best move was Ba4
    { lines: [{ uci: 'b5a4', ...(mateFinal !== undefined ? { mate: mateFinal } : { cp: cpFinal }) }] },
  ],
});

const dizerEm = (d: ReturnType<typeof detailGame>, idioma: Language = 'en'): string[] =>
  questionsForMove(d, d.moves.length)
    .filter((p) => p.id === 'resign')
    .flatMap((p) => [say(createTranslator(idioma), p.question), ...p.answer.map((r) => say(createTranslator(idioma), r))]);

describe('o fim declarado pelo PGN (comentário do Lichess)', () => {
  const com = (fim: string, term = 'Normal', lances = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 { ' + fim + ' }') => detailGame(pgn(['[Result "0-1"]', `[Termination "${term}"]`], lances));

  it('"White resigns." é desistência certa, até em posição que o engine via como ganha', () => {
    expect(resignationOf(com('White resigns.'))).toEqual({ loser: 'white', ply: 6, declared: true });
    const d = applyAnalysis(com('White resigns.'), analise(600));
    expect(dizerEm(d)).not.toEqual([]); // a pergunta aparece mesmo com +6, pois sabemos que foi desistência
  });

  it('tempo, abandono e mate declarados não são desistência, mesmo com Termination "Normal"', () => {
    expect(resignationOf(com('Black wins on time.'))).toBeUndefined();
    expect(resignationOf(com('Black wins by checkmate.'))).toBeUndefined();
  });

  it('sem comentário de fim continua deduzindo, e marca como não certa', () => {
    expect(resignationOf(detailGame(pgn(NORMAL)))).toEqual({ loser: 'white', ply: 6, declared: false });
  });
});

describe('desistenciaDe', () => {
  it('derrota sem mate e sem perda de tempo é desistência, e diz quem desistiu e onde', () => {
    expect(resignationOf(detailGame(pgn(NORMAL)))).toEqual({ loser: 'white', ply: 6, declared: false });
  });

  it('mate, tempo, abandono e empate não são desistência', () => {
    expect(resignationOf(detailGame(pgn(NORMAL, '1. f3 e5 2. g4 Qh4#')))).toBeUndefined();
    expect(resignationOf(detailGame(pgn(['[Result "0-1"]', '[Termination "Time forfeit"]'])))).toBeUndefined();
    expect(resignationOf(detailGame(pgn(['[Result "0-1"]', '[Termination "Abandoned"]'])))).toBeUndefined();
    expect(resignationOf(detailGame(pgn(['[Result "1/2-1/2"]', '[Termination "Normal"]'])))).toBeUndefined();
  });
});

describe('a pergunta "Era preciso desistir?"', () => {
  const partida = (a: SavedAnalysis) => applyAnalysis(detailGame(pgn(NORMAL)), a);

  it('posição não perdida: diz o lance que o engine via e como ficava a posição, sem prometer nada', () => {
    const d = partida(analise(-60));
    expect(dizerEm(d, 'en')).toEqual(['Was it necessary to resign?', 'The engine still saw the move Ba4. With it the position was a bit worse, not lost.']);
    expect(dizerEm(d, 'pt')[1]).toBe('O engine ainda via o lance Ba4. Com ele a posição ficava um pouco pior, e não perdida.');
    expect(dizerEm(d, 'en').join(' ')).not.toMatch(/would have|you would win/i);
    // a pior faixa que ainda não conta como perdida
    expect(dizerEm(partida(analise(-250)), 'en')[1]).toBe('The engine still saw the move Ba4. With it the position was worse, not lost.');
  });

  it('posição perdida (ou mate contra): diz que desistir era razoável', () => {
    expect(dizerEm(partida(analise(-700)), 'en')[1]).toBe('The engine saw the position as lost, even with the best move, Ba4. Resigning was reasonable.');
    expect(dizerEm(partida(analise(undefined, -3)), 'en')[1]).toContain('Resigning was reasonable');
  });

  it('posição melhor para quem "desistiu" (provável derrota por tempo): não pergunta nada', () => {
    expect(dizerEm(partida(analise(500)))).toEqual([]);
    expect(dizerEm(partida(analise(undefined, 3)))).toEqual([]);
    expect(dizerEm(partida(analise(99)))).not.toEqual([]); // até +0,99 ainda vale
  });

  it('só existe na posição final de uma partida desistida', () => {
    const d = partida(analise(-150));
    expect(questionsForMove(d, 3).some((p) => p.id === 'resign')).toBe(false);
    const porTempo = applyAnalysis(detailGame(pgn(['[Result "0-1"]', '[Termination "Time forfeit"]'])), analise(-150));
    expect(dizerEm(porTempo)).toEqual([]);
  });
});
