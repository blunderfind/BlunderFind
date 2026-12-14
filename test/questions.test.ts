import { describe, expect, it } from 'vitest';
import { applyAnalysis, type SavedAnalysis, type AnalyzedPosition } from '../src/core/analysis';
import { detailGame } from '../src/core/gameDetail';
import { createTranslator, say, type Language } from '../src/core/i18n';
import { positionState, deservesQuestions, positionChange, questionsForMove, howMuchWorse, stateArrow, type Question } from '../src/core/questions';

const pos = (uci: string, cp: number): AnalyzedPosition => ({ lines: [{ uci, cp }] });

/** Scholar's mate: Black goes wrong with 3...Nf6?? and gets mated. The move at ply 6 is the mistake. */
function pastor() {
  const d = detailGame('[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
  const a: SavedAnalysis = {
    version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '',
    positions: [
      pos('e2e4', 30), pos('e7e5', -30), pos('g1f3', 25), pos('b8c6', -10), pos('f1c4', 30),
      { lines: [{ uci: 'g7g6', cp: -40 }, { uci: 'd8e7', cp: -45 }, { uci: 'g8h6', cp: -60 }] }, // before 3...Nf6: Black to move
      { lines: [{ uci: 'h5f7', mate: 1 }] }, // after 3...Nf6??: White gives mate in 1
      { lines: [], terminal: 'mate' },
    ],
  };
  return applyAnalysis(d, a);
}

const fala = (p: Question, idioma: Language = 'pt'): string => p.answer.map((f) => say(createTranslator(idioma, undefined, 'en'), f)).join(' ');
const pergunta = (p: Question, idioma: Language = 'pt'): string => say(createTranslator(idioma, undefined, 'en'), p.question);

describe('mate deixado escapar em posição que continua ganha', () => {
  /** 4.d3?! lets 4.Qxf7# go, but White is still winning. */
  function mateEscapou() {
    const d = detailGame('[White "Manoale62"]\n[Black "Ana"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. d3 Bc5 *');
    const a: SavedAnalysis = {
      version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '',
      positions: [
        pos('e2e4', 30), pos('e7e5', -30), pos('d1h5', 25), pos('b8c6', -10), pos('f1c4', 30), pos('g8f6', -20),
        { lines: [{ uci: 'h5f7', mate: 1 }] },
        pos('f8c5', -300), // after 4.d3: Black to move, White still clearly winning
        pos('c1g5', 280),
      ],
    };
    return applyAnalysis(d, a);
  }

  it('o "por que não" fala do mate perdido e não diz que a posição piorou', () => {
    const d = mateEscapou();
    const p = questionsForMove(d, 7).find((x) => x.id === 'why_not')!;
    expect(fala(p, 'en')).toBe('Because it let go of a forced mate in 1 (with Qxf7#); afterwards you are winning.');
    expect(fala(p)).toBe('Porque deixou escapar um mate forçado em 1 (com Qxf7#); depois dele você está ganhando.');
    expect(fala(p, 'en')).not.toContain('got worse');
  });
});

describe('perguntas sobre um erro grave', () => {
  const d = pastor();
  const lista = questionsForMove(d, 6);
  const por = (id: Question['id']) => lista.find((p) => p.id === id)!;

  it('só aparecem em erros claros e com a análise do app', () => {
    expect(deservesQuestions(d.moves[5])).toBe(true);
    expect(questionsForMove(d, 1)).toEqual([]); // 1.e4 was not a mistake
    expect(questionsForMove(d, 99)).toEqual([]);
    const semAnalise = detailGame('[White "A"]\n[Black "B"]\n\n1. e4 e5 *');
    expect(questionsForMove(semAnalise, 2)).toEqual([]);
  });

  it('traz as cinco perguntas, na ordem', () => {
    expect(lista.map((p) => p.id)).toEqual(['cost', 'should', 'why_not', 'why_best', 'threat']);
  });

  it('quanto custou: o número e a avaliação de antes e depois, do lado de quem jogou', () => {
    expect(pergunta(por('cost'))).toBe('Foi erro mesmo? Quanto custou?');
    // no numbers or machine notation: the answer speaks like a person
    expect(fala(por('cost'))).toBe('Sim, foi um erro grave: antes de Nf6 você estava um pouco pior; depois dele, o adversário passa a ter mate em 1.');
    expect(fala(por('cost'), 'en')).toBe('Yes, it was a serious mistake: before Nf6 you were a bit worse; after it, the opponent has mate in 1.');
    expect(fala(por('cost'))).not.toMatch(/[−+]#|peões|cp|\d,\d/);
  });

  it('o que devia ter jogado: o melhor, as outras opções e onde ficou o lance jogado', () => {
    const r = fala(por('should'));
    expect(r).toContain('O melhor era g6: com ele você estaria um pouco pior.');
    expect(r).toContain('Qe7, Nh6 também eram boas.');
    expect(r).toContain('O seu lance não estava entre as 3 melhores do engine.');
  });

  it('por que não: a causa vem da resposta do adversário', () => {
    expect(pergunta(por('why_not'))).toBe('Por que não Nf6?');
    expect(fala(por('why_not'))).toBe('Porque depois deste lance o adversário passou a ter mate em 1.');
    expect(fala(por('why_not'), 'en')).toBe('Because after this move the opponent had mate in 1.');
  });

  it('por que o melhor era melhor: compara as duas avaliações', () => {
    expect(pergunta(por('why_best'))).toBe('Por que g6 era melhor?');
    expect(fala(por('why_best'))).toBe('g6 passa a ameaçar a dama em h5. Com g6 você estaria um pouco pior; com Nf6, está perdendo, com mate do adversário em 1.');
  });

  it('o que o adversário pode fazer: a melhor resposta e o que ela é', () => {
    const r = fala(por('threat'));
    expect(r).toContain('A melhor resposta do adversário é Qxf7#.');
    expect(r).toContain('Ela captura o peão em f7.');
    expect(r).toContain('É xeque-mate.');
  });

  it('as avaliações viram palavras, do lado de quem jogou', () => {
    const diz = (a: Parameters<typeof positionState>[0]) => say(createTranslator('pt', undefined, 'en'), positionState(a));
    expect(diz({ cp: 450 })).toBe('ganhando');
    expect(diz({ cp: 150 })).toBe('melhor');
    expect(diz({ cp: 50 })).toBe('um pouco melhor');
    expect(diz({ cp: 0 })).toBe('em posição igual');
    expect(diz({ cp: -50 })).toBe('um pouco pior');
    expect(diz({ cp: -250 })).toBe('pior');
    expect(diz({ cp: -900 })).toBe('perdendo');
    expect(diz({ mate: 3 })).toBe('com mate forçado em 3');
    expect(diz({ mate: -2 })).toBe('perdendo, com mate do adversário em 2');
  });

  it('é determinística: a mesma posição dá sempre as mesmas respostas', () => {
    expect(JSON.stringify(questionsForMove(pastor(), 6))).toBe(JSON.stringify(lista));
  });
});

describe('a mudança da posição em palavras', () => {
  const di = (idioma: Language, x: Parameters<typeof say>[1]): string => say(createTranslator(idioma, undefined, 'en'), x);

  it('diz de onde para onde a posição foi', () => {
    const x = positionChange({ cp: 150 }, { cp: -20 }, 170);
    expect(di('pt', x)).toBe('Você estava melhor e ficou em posição igual.');
    expect(di('en', x)).toBe('You were better and ended up on equal terms.');
  });

  it('quando a faixa não mudou, diz quanto piorou', () => {
    const x = positionChange({ cp: 900 }, { cp: 450 }, 450);
    expect(di('pt', x)).toBe('A posição piorou muito, mas você continuou ganhando.');
    expect(di('en', x)).toBe('The position got a lot worse, but you were still winning.');
  });

  it('sem as avaliações, só o quanto piorou', () => {
    expect(di('pt', positionChange(undefined, { cp: 0 }, 80))).toBe('A posição piorou um pouco.');
  });

  it('as faixas de quanto piorou e a seta curta', () => {
    expect([99, 100, 299, 300].map((c) => di('pt', howMuchWorse(c)))).toEqual(['um pouco', 'bastante', 'bastante', 'muito']);
    expect(di('pt', stateArrow({ cp: 0 }, { cp: -500 }))).toBe('em posição igual → perdendo');
  });
});

describe('imprecisões só têm perguntas quando a partida não tem erro grave', () => {
  const moves = '1. e4 e5 2. Nf3 Nc6 *';
  /** 2...Nc6 loses `perdaPretas` cp; everything else is best play. */
  function jogo(perdaPretas: number) {
    const d = detailGame('[White "Ana"]\n[Black "Bia"]\n\n' + moves);
    const a: SavedAnalysis = {
      version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '',
      positions: [
        pos('e2e4', 30),
        pos('e7e5', -30),
        pos('g1f3', 30),
        { lines: [{ uci: 'g8f6', cp: -30 }, { uci: 'b8c6', cp: -35 }] },
        pos('f1b5', 30 + perdaPretas),
      ],
    };
    return applyAnalysis(d, a);
  }

  it('partida limpa: a imprecisão de 40 cp ou mais ganha as perguntas, com resposta de imprecisão', () => {
    const d = jogo(60);
    const p = questionsForMove(d, 4);
    expect(p.length).toBeGreaterThan(0);
    expect(fala(p[0]!, 'en')).toContain('A small inaccuracy, not a serious mistake');
  });

  it('lance de menos de 40 cp continua sem perguntas', () => {
    expect(questionsForMove(jogo(20), 4)).toEqual([]);
  });
});

describe('partida em que ninguém sou eu: sem "você"', () => {
  it('troca o "você" pelo lado que jogou', async () => {
    const { withoutYou } = await import('../src/core/neutral');
    const { msg } = await import('../src/core/i18n');
    const m = msg('ans.cost_mistake', { san: 'Ne4', from: msg('ans.state_better'), to: msg('ans.state_equal') });
    expect(say(createTranslator('pt', undefined, 'en'), withoutYou(m, 'black'))).toBe('Sim, foi um erro: antes de Ne4 as pretas estavam melhor; depois, passaram a estar em posição igual.');
    expect(say(createTranslator('en'), withoutYou(m, 'white'))).toBe('Yes, it was a mistake: before Ne4 White was better; afterwards equal terms.'.replace('equal terms', 'on equal terms'));
    expect(withoutYou(msg('ans.because'), 'white').id).toBe('ans.because');
  });
});
