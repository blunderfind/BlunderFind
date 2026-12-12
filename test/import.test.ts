import { describe, expect, it } from 'vitest';
import { Library, type GameSummary } from '../src/core/library';
import { countMoves } from '../src/core/pgn';
import { normalize } from '../src/core/config';
import { pickRecent } from '../src/core/selection';

const jogo = (id: string, lances: number, extra = '') => {
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Nb8', 'd4', 'Nbd7'];
  const mov = sans.slice(0, lances).map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ');
  return `[Event "x"]\n[Site "https://lichess.org/game/${id}"]\n[Date "2026.10.01"]\n[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n[GameId "${id}"]\n[UTCDate "2026.10.01"]\n[UTCTime "12:00:0${id.length % 10}"]\n${extra}\n${mov} 1-0\n`;
};

describe('importação por lotes', () => {
  it('conta os lances do texto sem decifrar a partida', () => {
    expect(countMoves(jogo('AAAAAAAA', 8))).toBe(8);
    expect(countMoves('[Event "x"]\n\n1. e4 { [%clk 0:10:00] } { abertura } 1... e5 $2 2. Nf3 (2. f4) 1-0')).toBe(3);
  });

  it('ignora as partidas curtas (por jogador) antes de decifrar e conta quantas foram', async () => {
    const b = new Library();
    const texto = [jogo('AAAAAAA1', 4), jogo('AAAAAAA2', 12), jogo('AAAAAAA3', 20)].join('\n\n');
    const r = await b.importTextAsync(texto, { minMoves: 5 }); // 5 per player = at least 9 half-moves
    expect(r).toMatchObject({ read: 3, added: 2, tooShort: 1, duplicates: 0 });
    expect(b.size).toBe(2);
  });

  it('sem mínimo, importa tudo', async () => {
    const b = new Library();
    expect((await b.importTextAsync(jogo('AAAAAAA1', 2))).added).toBe(1);
  });

  it('reimportar reconhece pelo código do Lichess e avisa o andamento', async () => {
    const b = new Library();
    const jogos = Array.from({ length: 40 }, (_, i) => jogo(`G${String(i).padStart(7, '0')}`, 10)).join('\n\n');
    expect((await b.importTextAsync(jogos)).added).toBe(40);
    const andamento: number[] = [];
    const segunda = await b.importTextAsync(jogos, {}, (feitas) => andamento.push(feitas));
    expect(segunda).toMatchObject({ added: 0, duplicates: 40 });
    expect(andamento.at(-1)).toBe(40); // the last notice is the total
    expect(andamento.length).toBeGreaterThan(1); // there were notices along the way
  });

  it('o mínimo padrão é 15 lances por jogador e vem da configuração', () => {
    expect(normalize({}).minMovesImport).toBe(15);
    expect(normalize({ minMovesImport: 0 }).minMovesImport).toBe(0);
    expect(normalize({ minMovesImport: 999 }).minMovesImport).toBe(60);
    expect(normalize({ minMovesImport: -3 }).minMovesImport).toBe(0);
  });
});

describe('escolher as mais recentes para analisar', () => {
  const p = (id: string, data: string, extra: Partial<GameSummary> = {}): GameSummary =>
    ({ id, white: 'A', black: 'B', date: data, result: '1-0', plies: 40, evals: 0, origin: 'lichess', ...extra });
  const lista = [p('a', '2026.10.01'), p('b', '2026.10.30'), p('c', '2026.09.15', { analyzed: true }), p('d', '????.??.??'), p('e', '2026.10.20', { fromFen: true }), p('f', '2026.10.25')];
  const meu = (x: GameSummary) => (['a', 'f'].includes(x.id) ? ('loss' as const) : ('win' as const));

  it('as mais novas primeiro, sem as já analisadas, sem treino e com data desconhecida por último', () => {
    expect(pickRecent(lista, 10, false, meu)).toEqual(['b', 'f', 'a', 'd']);
    expect(pickRecent(lista, 2, false, meu)).toEqual(['b', 'f']);
  });

  it('pode pular as partidas que já vieram com avaliação do PGN', () => {
    const com = [...lista, p('g', '2026.10.28', { evals: 30 })];
    expect(pickRecent(com, 10, false, meu)).toEqual(['b', 'g', 'f', 'a', 'd']);
    expect(pickRecent(com, 10, false, meu, true)).toEqual(['b', 'f', 'a', 'd']);
  });

  it('só derrotas filtra pelo resultado de quem joga', () => {
    expect(pickRecent(lista, 10, true, meu)).toEqual(['f', 'a']);
  });
});