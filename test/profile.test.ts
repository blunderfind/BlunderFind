import { describe, expect, it } from 'vitest';
import { createTranslator, say, type Language, type Msg } from '../src/core/i18n';
import { aggregate, diagnose, openingFamily, filterGames, type ProfileGame } from '../src/core/profile';

/** A diagnosis text already in the requested language (the core returns texts without a language). */
const em = (x: Msg | undefined, idioma: Language = 'pt'): string => (x ? say(createTranslator(idioma), x) : '');

let contador = 0;
const jogo = (p: Partial<ProfileGame> = {}): ProfileGame => ({
  id: `g${++contador}`,
  date: '2026.10.01',
  origin: 'lichess',
  color: 'white',
  result: 'loss',
  opponent: 'Rival',
  opening: 'Sicilian Defense',
  moves: 30,
  avgLoss: 60,
  accuracy: 85,
  phases: [
    { moves: 10, avgLoss: 40 },
    { moves: 10, avgLoss: 60 },
    { moves: 10, avgLoss: 60 },
    { moves: 0, avgLoss: null },
  ],
  peak: 50,
  peakPly: 10,
  peakMoveNumber: 5,
  unconvertedAdvantage: false,
  missedMates: 0,
  blunders: 0,
  lossByOneMove: false,
  source: 'pgn',
  fromFen: false,
  ...p,
});

const muitas = (n: number, p: Partial<ProfileGame> = {}) => Array.from({ length: n }, () => jogo(p));

describe('familiaDaAbertura', () => {
  it('pega o nome antes dos dois-pontos', () => {
    expect(openingFamily('Sicilian Defense: Alapin Variation')).toBe('Sicilian Defense');
    expect(openingFamily(undefined)).toBe('Sem nome');
    expect(openingFamily('?')).toBe('Sem nome');
  });
});

describe('filtrarPartidas', () => {
  const ps = [
    jogo({ origin: 'lichess', color: 'white', date: '2026.05.01' }),
    jogo({ origin: 'lucas', color: 'black', date: '2026.10.01', opponent: 'Maia-1600' }),
    jogo({ fromFen: true }),
    jogo({ result: 'unknown' }),
  ];
  it('por origem, cor, data e adversário; variantes e resultado indefinido ficam de fora', () => {
    expect(filterGames(ps, {})).toHaveLength(2);
    expect(filterGames(ps, { origin: 'lucas' })).toHaveLength(1);
    expect(filterGames(ps, { color: 'white' })).toHaveLength(1);
    expect(filterGames(ps, { since: '2026.09.01' })).toHaveLength(1);
    expect(filterGames(ps, { opponent: 'maia' })).toHaveLength(1);
    expect(filterGames(ps, { includeVariants: true })).toHaveLength(3);
  });
});

describe('agregar', () => {
  it('conta resultados, aproveitamento e conversão de vantagem', () => {
    const ps = [
      ...muitas(6, { result: 'win', peak: 400 }),
      ...muitas(2, { result: 'draw', peak: 500, unconvertedAdvantage: true }),
      ...muitas(2, { result: 'loss', peak: 350, unconvertedAdvantage: true, missedMates: 1 }),
    ];
    const a = aggregate(ps);
    expect(a).toMatchObject({ n: 10, wins: 6, draws: 2, losses: 2, scoreRate: 70 });
    expect(a.advantage).toEqual({ games: 10, won: 6, unconverted: 4, rate: 60 });
    expect(a.mates).toEqual({ total: 2, games: 2 });
  });

  it('agrupa por mês', () => {
    const a = aggregate([jogo({ date: '2026.09.03' }), jogo({ date: '2026.09.20', result: 'win' }), jogo({ date: '2026.10.01' })]);
    expect(a.porMes.map((m) => [m.month, m.games])).toEqual([['2026-09', 2], ['2026-10', 1]]);
    expect(a.porMes[0]?.scoreRate).toBe(50);
  });
});

describe('diagnosticar: qual é o BASE', () => {
  it('com poucas partidas não inventa diagnóstico', () => {
    const d = diagnose(muitas(5));
    expect(d.sufficient).toBe(false);
    expect(d.base).toBeNull();
  });

  it('o BASE é o ponto fraco que afetou mais partidas (vantagem desperdiçada, no caso)', () => {
    const ps = [
      ...muitas(20, { result: 'loss', peak: 400, unconvertedAdvantage: true }),
      ...muitas(5, { result: 'loss', lossByOneMove: true }),
      ...muitas(3, { result: 'loss', missedMates: 2 }),
      ...muitas(22, { result: 'win' }),
    ];
    const d = diagnose(ps);
    expect(d.sufficient).toBe(true);
    expect(d.base?.id).toBe('advantage');
    expect(d.base?.games).toBe(20);
    expect(d.base?.percent).toBe(40);
    expect(d.base?.severity).toBe('alta');
    expect(em(d.base?.sentence)).toContain('Em 20 das suas 50 partidas (40%)');
    expect(em(d.base?.sentence, 'en')).toContain('In 20 of your 50 games (40%)');
    expect(d.base?.ids).toHaveLength(20); // the games that make up the finding, to click and see each one
    expect(d.others.map((x) => x.id)).toEqual(['oneMove', 'mate']);
  });

  it('para outro jogador o BASE pode ser outro: aqui, derrotas por um erro só', () => {
    const ps = [
      ...muitas(15, { result: 'loss', lossByOneMove: true }),
      ...muitas(2, { result: 'loss', peak: 400, unconvertedAdvantage: true }),
      ...muitas(13, { result: 'win' }),
    ];
    const d = diagnose(ps);
    expect(d.base?.id).toBe('oneMove');
    expect(em(d.base?.sentence)).toContain('15 das suas 17 derrotas');
    expect(em(d.base?.sentence, 'en')).toContain('15 of your 17 losses');
  });

  it('a fase fraca nunca é o BASE (diz onde, não por quê), mesmo afetando mais partidas', () => {
    const fraca = { moves: 10, avgLoss: 150 };
    const ps = [
      ...muitas(25, { avgLoss: 70, result: 'win', phases: [{ moves: 10, avgLoss: 30 }, fraca, { moves: 10, avgLoss: 60 }, { moves: 5, avgLoss: 50 }] }),
      ...muitas(6, { result: 'loss', lossByOneMove: true }),
    ];
    const d = diagnose(ps);
    expect(d.base?.id).toBe('oneMove');
    expect(d.others.at(-1)?.id).toBe('phase');
  });

  it('acusa "erra mais quando joga rápido" só quando os erros graves se concentram nos lances rápidos', () => {
    const concentrado = muitas(30, { pace: { measured: 40, fast: 8, blunders: 2, fastBlunders: 2 } }); // 20% of the moves, 100% of the serious ones
    const d = diagnose(concentrado);
    const ritmo = [d.base, ...d.others].find((x) => x?.id === 'pace');
    expect(ritmo?.number).toBe('100%');
    expect(em(ritmo?.sentence)).toContain('60 dos seus 60 erros graves');
    expect(em(ritmo?.sentence, 'en')).toContain('60 of your 60 blunders');

    const proporcional = muitas(30, { pace: { measured: 40, fast: 8, blunders: 2, fastBlunders: 0 } });
    expect([diagnose(proporcional).base, ...diagnose(proporcional).others].some((x) => x?.id === 'pace')).toBe(false);
  });

  it('aponta a fase mais fraca quando ela destoa da média', () => {
    const fraca = { moves: 10, avgLoss: 150 };
    const ps = muitas(20, {
      avgLoss: 70,
      phases: [{ moves: 10, avgLoss: 30 }, fraca, { moves: 10, avgLoss: 60 }, { moves: 5, avgLoss: 50 }],
    });
    const d = diagnose(ps);
    const fase = [d.base, ...d.others].find((x) => x?.id === 'phase');
    expect(em(fase?.title)).toContain('meio-jogo');
    expect(em(fase?.title)).toContain('11–20');
    expect(em(fase?.title, 'en')).toBe('Your weakest phase is the middlegame (moves 11–20)');
  });

  it('aponta uma abertura que está custando partidas', () => {
    const ps = [
      ...muitas(10, { opening: 'Scandinavian Defense', color: 'black', result: 'loss' }),
      ...muitas(30, { opening: 'English Opening', result: 'win' }),
    ];
    const d = diagnose(ps);
    const ab = [d.base, ...d.others].find((x) => x?.id === 'opening');
    expect(em(ab?.title)).toContain('Scandinavian Defense');
    expect(em(ab?.title, 'en')).toBe('One opening is costing you games: Scandinavian Defense');
    expect(ab?.games).toBe(10);
  });
});

describe('diagnosticar: desistência precoce', () => {
  const desistiu = (aval: number | null, extra: Partial<ProfileGame> = {}): ProfileGame => jogo({ resignation: { ply: 40, evalCp: aval }, ...extra });

  it('conta só as desistências em que o engine não via a posição perdida, e nunca é o BASE', () => {
    const ps = [
      ...Array.from({ length: 6 }, () => desistiu(-50)), // ainda ok
      ...Array.from({ length: 3 }, () => desistiu(-250)), // pior, mas não perdida
      ...Array.from({ length: 8 }, () => desistiu(-700)), // claramente perdida
      ...Array.from({ length: 3 }, () => desistiu(500)), // posição ganha: quase certo que foi tempo ou abandono, não desistência
      desistiu(null), // sem avaliação: não dá para dizer
      ...Array.from({ length: 4 }, () => jogo({ result: 'win' })),
    ];
    const d = diagnose(ps);
    const a = [d.base, ...d.others].find((x) => x?.id === 'notLost')!;
    // 9 desistências + 3 em posição ganha (500), no mesmo cartão
    expect(a.games).toBe(12);
    expect(a.ids).toHaveLength(12);
    expect(a.composition?.map((c) => c.n)).toEqual([9, 3]);
    // o BASE é uma causa: este cartão nunca é o BASE mesmo sendo o que mais afeta partidas
    expect(d.base?.id).not.toBe('notLost');
    expect(em(a.sentence)).toContain('12 das suas 21 derrotas (57%)');
    expect(em(a.sentence)).toContain('Em 9 delas você desistiu.');
    expect(em(a.sentence)).toContain('Em 3 o PGN não diz por que acabou');
    expect(em(a.sentence, 'en')).toContain('You resigned in 9 of them.');
  });

  it('com poucas desistências (menos de 5) não é padrão e não aparece', () => {
    const ps = [...Array.from({ length: 4 }, () => desistiu(-50)), ...Array.from({ length: 10 }, () => jogo({ result: 'win' }))];
    const d = diagnose(ps);
    expect([d.base, ...d.others].some((x) => x?.id === 'notLost')).toBe(false);
  });
});

describe('diagnosticar: derrota em posição ganha', () => {
  const terminou = (aval: number | null): ProfileGame => jogo({ resignation: { ply: 40, evalCp: aval } });

  it('junta no mesmo cartão as derrotas em posição ganha e as desistências de posição não perdida, severidade alta, sem ser o BASE', () => {
    const ps = [
      ...Array.from({ length: 6 }, () => terminou(450)), // ganha: +4,5
      ...Array.from({ length: 2 }, () => terminou(250)), // melhor, mas não é ganha nem desistência: fica de fora
      ...Array.from({ length: 5 }, () => terminou(-50)), // desistência em posição ok
      terminou(null),
      ...Array.from({ length: 4 }, () => jogo({ result: 'win' })),
    ];
    const d = diagnose(ps);
    const g = [d.base, ...d.others].find((x) => x?.id === 'notLost')!;
    expect(g.games).toBe(11);
    expect(g.severity).toBe('alta');
    expect(d.base?.id).not.toBe('notLost');
    expect(g.composition?.map((c) => [c.n, c.percent])).toEqual([[5, 45], [6, 55]]);
    expect(em(g.sentence)).toContain('11 das suas 14 derrotas (79%)');
    expect(em(g.sentence)).toContain('Em 5 delas você desistiu.');
    expect(em(g.sentence)).toContain('Em 6 o PGN não diz por que acabou');
  });

  it('quando o PGN diz que foi desistência, a posição ganha conta como desistência de posição ganha, não como "provável relógio"', () => {
    const certa = (aval: number): ProfileGame => jogo({ resignation: { ply: 40, evalCp: aval, declared: true } });
    const ps = [...Array.from({ length: 4 }, () => certa(600)), ...Array.from({ length: 2 }, () => terminou(450)), ...Array.from({ length: 10 }, () => jogo({ result: 'win' }))];
    const g = [diagnose(ps).base, ...diagnose(ps).others].find((x) => x?.id === 'notLost')!;
    expect(g.composition?.map((c) => c.n)).toEqual([4, 2]);
    expect(em(g.sentence)).toContain('Em 4 delas você desistiu, e em 4 dessas o engine via você ganhando.');
    expect(em(g.sentence)).toContain('Em 2 o PGN não diz por que acabou');
  });

  it('com menos de 5 casos não aparece', () => {
    const ps = [...Array.from({ length: 4 }, () => terminou(450)), ...Array.from({ length: 10 }, () => jogo({ result: 'win' }))];
    expect([diagnose(ps).base, ...diagnose(ps).others].some((x) => x?.id === 'notLost')).toBe(false);
  });
});
