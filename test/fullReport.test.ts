import { describe, expect, it } from 'vitest';
import { endingType, fullReport, gameExtras, MIN_OPENING_GAMES, type GameExtras } from '../src/core/fullReport';
import type { ProfileGame } from '../src/core/profile';
import { applyAnalysis } from '../src/core/analysis';
import { detailGame } from '../src/core/gameDetail';
import { summarizeGame } from '../src/core/report';

const extras = (over: Partial<GameExtras> = {}): GameExtras => ({
  quality: [2, 1, 0, 0, 1],
  me: Array.from({ length: 10 }, () => [90, 1] as [number, number]),
  opponent: Array.from({ length: 10 }, () => [80, 1] as [number, number]),
  spots: [],
  ...over,
});

const game = (id: string, over: Partial<ProfileGame> = {}): ProfileGame =>
  ({ id, date: '2026.05.01', color: 'white', result: 'loss', opening: 'English Opening', moves: 30, accuracy: 70, phases: [{ moves: 10, avgLoss: 40 }], extras: extras(), ...over }) as ProfileGame;

describe('relatório completo', () => {
  it('reconhece o tipo de final pelas peças que sobraram', () => {
    expect(endingType('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBeUndefined();
    expect(endingType('4k3/pp6/8/8/8/8/PP6/4K3 w - - 0 1')).toBe('pawns');
    expect(endingType('r3k3/8/8/8/8/8/8/R3K3 w - - 0 1')).toBe('rook');
    expect(endingType('r3k3/8/8/8/8/8/8/2B1K3 w - - 0 1')).toBe('rookMinor');
    expect(endingType('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1')).toBe('minor');
    expect(endingType('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1')).toBe('queen');
  });

  it('soma a qualidade dos lances e a precisão ao longo da partida', () => {
    const r = fullReport([game('a'), game('b'), game('sem', { extras: undefined })]);
    expect(r.measured).toBe(2);
    expect(r.moves).toBe(8);
    expect(r.bestPct).toBe(50);
    expect(r.blunderPct).toBe(25);
    expect(r.duration.me[0]).toBe(90);
    expect(r.duration.opponent[9]).toBe(80);
    expect(r.months).toHaveLength(1);
    expect(r.months[0]!.phaseLoss).toEqual([40, null, null, null]);
  });

  it('só mostra abertura com partidas suficientes e não repete a mesma em melhor e pior', () => {
    const many = (opening: string, accuracy: number, n: number) => Array.from({ length: n }, (_, i) => game(`${opening}${i}`, { opening, accuracy }));
    const r = fullReport([...many('A', 90, MIN_OPENING_GAMES), ...many('B', 60, MIN_OPENING_GAMES), ...many('C', 10, 2)]);
    expect(r.openings.best.map((o) => o.name)).toEqual(['A']);
    expect(r.openings.worst.map((o) => o.name)).toEqual(['B']);
    expect(fullReport(many('A', 90, MIN_OPENING_GAMES)).openings.worst).toEqual([]);
  });

  it('o erro repetido conta partidas diferentes, não lances da mesma partida', () => {
    const spot = { key: 'posicao', ply: 7, number: '4.', san: 'Qh5', blunder: true };
    const r = fullReport([game('a', { extras: extras({ spots: [spot, { ...spot, ply: 11 }] }) }), game('b', { date: '2026.06.01', extras: extras({ spots: [spot] }) })]);
    expect(r.repeatedTotal).toBe(1);
    expect(r.repeated[0]).toMatchObject({ san: 'Qh5', games: 2, blunders: 2, id: 'b', ply: 7 });
  });
});

describe('números de uma partida analisada pelo app', () => {
  const d = applyAnalysis(detailGame('[White "Ana"]\n[Black "Eu"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'), {
    version: 1, engineId: 'sf', engineName: 'Stockfish', limit: { depth: 14 }, multipv: 3, createdAt: '',
    positions: [
      { lines: [{ uci: 'e2e4', cp: 30 }] },
      { lines: [{ uci: 'e7e5', cp: -30 }] },
      { lines: [{ uci: 'g1f3', cp: 25 }] },
      { lines: [{ uci: 'b8c6', cp: -10 }] },
      { lines: [{ uci: 'f1c4', cp: 30 }] },
      { lines: [{ uci: 'g7g6', cp: -40 }] },
      { lines: [{ uci: 'd1f7', mate: 1 }] },
      { lines: [], terminal: 'mate' },
    ],
  });

  it('separa os lances por qualidade e guarda a posição da gafe', () => {
    const x = gameExtras(d, summarizeGame(d, { white: 'Ana', black: 'Eu' }, ['Eu'])!)!;
    expect(x.quality).toEqual([2, 0, 0, 0, 1]);
    expect(x.top).toEqual({ hits: 2, total: 3 });
    expect(x.spots).toEqual([expect.objectContaining({ san: 'Nf6', number: '3...', ply: 6, blunder: true })]);
  });
});
