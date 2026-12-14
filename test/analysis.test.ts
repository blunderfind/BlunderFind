import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyAnalysis, whiteEvaluation, classify, moveLoss, points, CEILING, DECIDED,
  type SavedAnalysis, type AnalyzedPosition,
} from '../src/core/analysis';
import { ConfigFile, DEFAULT_CONFIG, isMyName, analysisLimit, normalize } from '../src/core/config';
import { detailGame } from '../src/core/gameDetail';
import { createTranslator, say } from '../src/core/i18n';
import { AnalysisQueue, type QueueState } from '../src/core/queue';

const pos = (cp: number, uci = 'e2e4'): AnalyzedPosition => ({ lines: [{ uci, cp }] });

describe('pontos / perda', () => {
  it('mate vale o teto e cp é limitado', () => {
    expect(points({ mate: 3 })).toBe(CEILING);
    expect(points({ mate: -2 })).toBe(-CEILING);
    expect(points({ cp: 5000 })).toBe(CEILING);
  });

  it('perda é a queda da avaliação de quem jogou', () => {
    // before: +100 for the player to move; after, the opponent (to move) sees +80 => whoever moved ended at -80
    expect(moveLoss(pos(100, 'a2a3'), pos(80), 'g1f3')).toBe(180);
  });

  it('jogar o melhor lance nunca perde, mesmo com ruído da busca', () => {
    expect(moveLoss(pos(100, 'e2e4'), pos(-50), 'e2e4')).toBe(0);
  });

  it('perder um mate vira perda grande (limitada ao nível "decidido"), e dar mate não perde nada', () => {
    const antes: AnalyzedPosition = { lines: [{ uci: 'h5f7', mate: 2 }] };
    expect(moveLoss(antes, pos(0), 'a2a3')).toBe(DECIDED);
    expect(moveLoss(antes, { lines: [], terminal: 'mate' }, 'h5f7')).toBe(0);
  });

  it('mudar só o quanto a posição está ganha (ou perdida) não custa nada', () => {
    // +14 -> +7.8 for the player who moved: both are "won"
    expect(moveLoss(pos(1400, 'a2a3'), pos(-780, 'b2b3'), 'h2h3')).toBe(0);
    // already lost, and it gets worse: -4.7 -> -8.7
    expect(moveLoss(pos(-470, 'a2a3'), pos(870, 'b2b3'), 'h2h3')).toBe(30);
    // but going from won to lost still counts in full
    expect(moveLoss(pos(800, 'a2a3'), pos(800, 'b2b3'), 'h2h3')).toBe(1000);
  });

  it('classifica por faixas', () => {
    expect(classify(20)).toBeUndefined();
    expect(classify(50)).toBe(6);
    expect(classify(120)).toBe(2);
    expect(classify(300)).toBe(4);
  });
});

describe('avaliacaoBrancas', () => {
  it('inverte o sinal quando quem joga são as pretas', () => {
    expect(whiteEvaluation(pos(40), true)).toEqual({ cp: 40 });
    expect(whiteEvaluation(pos(40), false)).toEqual({ cp: -40 });
    expect(whiteEvaluation({ lines: [{ uci: 'a', mate: 3 }] }, false)).toEqual({ mate: -3 });
  });

  it('posição final de mate dá vitória a quem não está a jogar', () => {
    expect(whiteEvaluation({ lines: [], terminal: 'mate' }, false)).toMatchObject({ mate: 1, end: 'mate' });
  });
});

describe('aplicarAnalise', () => {
  const d = detailGame('[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Qh5 Nc6 *');
  const analise: SavedAnalysis = {
    version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '',
    positions: [
      { lines: [{ uci: 'e2e4', cp: 30 }, { uci: 'd2d4', cp: 25 }] }, // inicial, brancas jogam
      pos(-30, 'e7e5'), // after 1.e4 (Black to move)
      pos(25, 'g1f3'), // after 1...e5 (White to move)
      pos(300, 'b8c6'), // after 2.Qh5: Black sees +300 => was 2.Qh5 very bad? (synthetic test)
      pos(-20, 'g1f3'),
    ],
  };
  const r = applyAnalysis(d, analise);

  it('usa a análise como fonte e registra qual engine', () => {
    expect(r.evaluationSource).toBe('analise');
    expect(r.analysis).toMatchObject({ engine: 'Stockfish 19', multipv: 3 });
    // the limit is a text without a language: the screen translates it on the spot
    expect(r.analysis?.limit).toEqual({ id: 'limit.depth', params: { n: 14 } });
    expect(say(createTranslator('pt', undefined, 'en'), r.analysis!.limit)).toBe('profundidade 14');
    expect(say(createTranslator('en'), r.analysis!.limit)).toBe('depth 14');
  });

  it('avaliação sempre do ponto de vista das brancas', () => {
    expect(r.moves[0]?.evaluation).toEqual({ cp: 30 }); // after 1.e4, Black to move sees -30
    expect(r.moves[2]?.evaluation).toEqual({ cp: -300 }); // after 2.Qh5, Black sees +300 => White -300
  });

  it('marca o lance ruim, diz o melhor e guarda o ranking', () => {
    const qh5 = r.moves[2]!;
    expect(qh5.loss).toBe(325); // before +25 for White; after -(300) => -300
    expect(qh5.nags).toEqual([4]);
    expect(qh5.best).toBe('Nf3');
    // the program's comment is text without a language; the PGN's (comentario) is erased when there is its own
    // analysis
    expect(qh5.comment).toBeUndefined();
    const frase = (idioma: 'pt' | 'en') => qh5.appComment!.map((f) => say(createTranslator(idioma, undefined, 'en'), f)).join(' ');
    expect(frase('pt')).toContain('Erro grave: Qh5. Você estava em posição igual e ficou perdendo.');
    expect(frase('pt')).toContain('O melhor era Nf3.');
    expect(frase('en')).toContain('Blunder: Qh5. You were on equal terms and ended up losing.');
    expect(frase('en')).toContain('The best was Nf3.');
    expect(r.moves[0]?.rank).toBe(1);
  });
});

describe('config', () => {
  it('corrige valores fora do limite e remove nomes repetidos', () => {
    const c = normalize({ depth: 99, multipv: 0, myNames: [' Manoale62 ', 'manoale62', '', 'Alencar'] });
    expect(c.depth).toBe(30);
    expect(c.multipv).toBe(1);
    expect(c.myNames).toEqual(['Manoale62', 'Alencar']);
  });

  it('o treino sem dicas é o padrão e a escolha é guardada', () => {
    expect(DEFAULT_CONFIG.showDestinations).toBe(false);
    expect(normalize({ showDestinations: true }).showDestinations).toBe(true);
    // changing another field does not turn the hints on by accident
    expect(normalize({ depth: 20 }).showDestinations).toBe(false);
  });

  it('lembra as escolhas do Jogar e descarta valores inválidos', () => {
    const c = normalize({ game: { engineId: 'maia-1600', color: 'b', time: '15+10', elo: 1800, analyze: false } });
    expect(c.game).toEqual({ engineId: 'maia-1600', color: 'b', time: '15+10', elo: 1800, analyze: false });
    const ruim = normalize({ game: { color: 'x' as 'w', time: 'abc', elo: 99999 } });
    expect(ruim.game).toMatchObject({ color: 'w', time: '10+6', elo: undefined, analyze: true });
  });

  it('a configuração gravada em arquivo volta igual na próxima abertura (engine, nomes, jogo)', () => {
    const arquivo = join(mkdtempSync(join(tmpdir(), 'manoale-cfg-')), 'config.json');
    const a = new ConfigFile(arquivo);
    a.save({ analysisEngineId: 'stockfish-stockfish-exe', myNames: ['Manoale62'] });
    a.save({ game: { engineId: 'maia-1600', color: 'r', time: 'sem', elo: undefined, analyze: true } });
    const b = new ConfigFile(arquivo); // "reabre o app"
    expect(b.get()).toMatchObject({
      analysisEngineId: 'stockfish-stockfish-exe',
      myNames: ['Manoale62'],
      game: { engineId: 'maia-1600', color: 'r', time: 'sem' },
    });
    // clearing the engine choice ("Automatic") is also remembered
    b.save({ analysisEngineId: '' });
    expect(new ConfigFile(arquivo).get().analysisEngineId).toBeUndefined();
  });

  it('reconhece o seu nome sem diferenciar maiúsculas', () => {
    expect(isMyName('MANOALE62', normalize({ myNames: ['Manoale62'] }))).toBe(true);
    expect(isMyName('Maia-1300', normalize({ myNames: ['Manoale62'] }))).toBe(false);
  });

  it('o limite depende do tipo de engine', () => {
    expect(analysisLimit('maia', DEFAULT_CONFIG)).toEqual({ nodes: 1 });
    expect(analysisLimit('lc0', DEFAULT_CONFIG)).toEqual({ nodes: 800 });
    expect(analysisLimit('stockfish', DEFAULT_CONFIG)).toEqual({ depth: 14 });
  });
});

describe('FilaAnalise', () => {
  it('processa uma de cada vez, ignora repetidas e informa o progresso', async () => {
    const feitos: string[] = [];
    const estados: QueueState[] = [];
    const fila = new AnalysisQueue(
      async (id, progresso) => {
        progresso(1, 2);
        await new Promise((ok) => setTimeout(ok, 5));
        progresso(2, 2);
        feitos.push(id);
      },
      (e) => estados.push(e),
    );
    fila.add(['a', 'b']);
    fila.add(['b', 'c']);
    await new Promise((ok) => setTimeout(ok, 120));
    expect(feitos).toEqual(['a', 'b', 'c']);
    const fim = fila.state();
    expect(fim).toMatchObject({ active: false, queued: 0, completed: 3, failures: [] });
    expect(estados.some((e) => e.current?.id === 'b' && e.current.done === 2)).toBe(true);
  });

  it('uma falha não derruba a fila e fica registrada', async () => {
    const fila = new AnalysisQueue(
      async (id) => {
        if (id === 'ruim') throw new Error('engine travou');
      },
      () => undefined,
    );
    fila.add(['ruim', 'bom']);
    await new Promise((ok) => setTimeout(ok, 50));
    expect(fila.state()).toMatchObject({ completed: 1, failures: [{ id: 'ruim', error: 'engine travou' }] });
  });

  it('uma análise pedida logo depois de cancelar não nasce cancelada', async () => {
    const feitos: string[] = [];
    const fila = new AnalysisQueue(
      async (id, _p, cancelado) => {
        for (let i = 0; i < 20 && !cancelado(); i++) await new Promise((ok) => setTimeout(ok, 5));
        if (cancelado()) throw new Error('cancelado');
        feitos.push(id);
      },
      () => undefined,
    );
    fila.add(['a', 'b']);
    await new Promise((ok) => setTimeout(ok, 15));
    fila.cancel();
    fila.add(['nova']); // before the previous one finishes stopping
    for (let i = 0; i < 200 && fila.state().active; i++) await new Promise((ok) => setTimeout(ok, 20));
    expect(feitos).toEqual(['nova']);
    expect(fila.state()).toMatchObject({ active: false, failures: [] });
  });

  it('cancelar sem nada rodando não deixa o próximo pedido cancelado', async () => {
    const feitos: string[] = [];
    const fila = new AnalysisQueue(
      async (id, _p, cancelado) => {
        if (cancelado()) throw new Error('cancelado');
        feitos.push(id);
      },
      () => undefined,
    );
    fila.cancel();
    fila.add(['a']);
    await new Promise((ok) => setTimeout(ok, 30));
    expect(feitos).toEqual(['a']);
  });

  it('cancelar interrompe a atual e esvazia a fila', async () => {
    let cancelou = false;
    const fila = new AnalysisQueue(
      async (_id, _p, cancelado) => {
        for (let i = 0; i < 50 && !cancelado(); i++) await new Promise((ok) => setTimeout(ok, 5));
        if (cancelado()) {
          cancelou = true;
          throw new Error('cancelado');
        }
      },
      () => undefined,
    );
    fila.add(['a', 'b', 'c']);
    await new Promise((ok) => setTimeout(ok, 20));
    fila.cancel();
    await new Promise((ok) => setTimeout(ok, 60));
    expect(cancelou).toBe(true);
    expect(fila.state()).toMatchObject({ active: false, queued: 0, failures: [] });
  });
});
