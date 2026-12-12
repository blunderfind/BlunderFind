import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  maiaElo, gameEnd, formatClock, parseTimeControl, gameLimit, buildPgn, pgnName, pgnClock,
} from '../src/core/game';
import { detailGame } from '../src/core/gameDetail';
import { readGame } from '../src/core/pgn';

const jogar = (...sans: string[]) => {
  const x = new Chess();
  sans.forEach((s) => x.move(s));
  return x;
};

describe('fimDeJogo', () => {
  it('reconhece mate dos dois lados', () => {
    expect(gameEnd(jogar('f3', 'e5', 'g4', 'Qh4#'))).toEqual({ result: '0-1', reason: 'checkmate', ending: 'Checkmate' });
    expect(gameEnd(jogar('e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'))).toMatchObject({ result: '1-0' });
  });

  it('reconhece repetição tripla e afogamento', () => {
    const rep = jogar('Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8');
    expect(gameEnd(rep)).toEqual({ result: '1/2-1/2', reason: 'repetition', ending: 'Threefold repetition' });
    const afogado = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(gameEnd(afogado)?.ending).toBe('Stalemate');
    expect(gameEnd(afogado)?.reason).toBe('stalemate');
  });

  it('partida em andamento não termina', () => {
    expect(gameEnd(jogar('e4', 'e5'))).toBeNull();
  });
});

describe('relógio', () => {
  it('lê o controle de tempo', () => {
    expect(parseTimeControl('10+6')).toEqual({ baseSec: 600, incrementSec: 6 });
    expect(parseTimeControl('0,5 + 2')).toEqual({ baseSec: 30, incrementSec: 2 });
    expect(parseTimeControl('sem')).toBeNull();
  });

  it('formata para a tela e para o PGN', () => {
    expect(formatClock(598_400)).toBe('9:58');
    expect(formatClock(7_400)).toBe('0:07.4');
    expect(formatClock(-5)).toBe('0:00.0');
    expect(pgnClock(3_725_000)).toBe('1:02:05');
  });
});

describe('engine', () => {
  it('Maia usa 1 nó e é gravada como o Lucas grava', () => {
    expect(gameLimit('maia')).toEqual({ nodes: 1 });
    expect(gameLimit('stockfish')).toEqual({ movetimeMs: 700 });
    expect(pgnName('Maia 1600', 'maia')).toBe('Maia-1600');
    expect(pgnName('Stockfish 19', 'stockfish')).toBe('Stockfish 19');
    expect(maiaElo('Maia 1600')).toBe('1600');
    expect(maiaElo('Stockfish 19')).toBeUndefined();
  });
});

describe('montarPgn', () => {
  const dados = {
    white: 'Manoale62',
    black: 'Maia-1600',
    blackElo: '1600',
    date: new Date(2026, 9, 30),
    timeControl: { baseSec: 600, incrementSec: 6 },
    moves: [
      { san: 'e4', clockMs: 604_000 },
      { san: 'c5', clockMs: 603_000 },
      { san: 'Nf3', clockMs: 608_000 },
    ],
    result: '1/2-1/2' as const,
    ending: 'Draw by agreement',
  };

  it('gera cabeçalhos e tempos no formato do Lichess', () => {
    const pgn = buildPgn(dados);
    expect(pgn).toContain('[Site "BlunderFind"]');
    expect(pgn).toContain('[Date "2026.10.30"]');
    expect(pgn).toContain('[TimeControl "600+6"]');
    expect(pgn).toContain('1. e4 { [%clk 0:10:04] } 1... c5 { [%clk 0:10:03] } 2. Nf3 { [%clk 0:10:08] } 1/2-1/2');
  });

  it('o app consegue ler de volta o que ele mesmo gravou', () => {
    const pgn = buildPgn(dados);
    const p = readGame(pgn);
    expect(p).toMatchObject({ white: 'Manoale62', black: 'Maia-1600', plies: 3, result: '1/2-1/2', origin: 'blunderfind' });
    const d = detailGame(pgn);
    expect(d.moves.map((l) => l.san)).toEqual(['e4', 'c5', 'Nf3']);
  });

  it('sem relógio, não escreve [%clk] nem TimeControl', () => {
    const pgn = buildPgn({ ...dados, timeControl: null, moves: dados.moves.map((l) => ({ san: l.san })) });
    expect(pgn).not.toContain('%clk');
    expect(pgn).not.toContain('TimeControl');
    expect(pgn).toContain('1. e4 c5 2. Nf3 1/2-1/2');
  });

  it('partida que começa de uma posição: grava SetUp/FEN e numera a partir do lance certo', () => {
    // Black to move on move 10 (the move where the player wanted to have played Nd7)
    const fen = 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2N1PN2/PP2BPPP/R1BQ1RK1 b - - 3 10';
    const pgn = buildPgn({
      ...dados,
      initialFen: fen,
      white: 'Maia-1600',
      black: 'Manoale62',
      timeControl: null,
      moves: [{ san: 'Bd7' }, { san: 'b3' }, { san: 'Rc8' }],
      result: '1/2-1/2',
    });
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${fen}"]`);
    expect(pgn).toContain('[Event "Game against an engine (from a position)"]');
    expect(pgn).toContain('10... Bd7 11. b3 Rc8 1/2-1/2');
    // the app reads back the same game, with the 3 moves and the starting position
    expect(readGame(pgn).plies).toBe(3);
    const d = detailGame(pgn);
    expect(d.moves.map((l) => l.san)).toEqual(['Bd7', 'b3', 'Rc8']);
    expect(d.initialFen).toBe(fen);
  });

  it('a mesma sequência de lances a partir de posições diferentes são partidas diferentes', () => {
    const base = { ...dados, timeControl: null, moves: [{ san: 'Bd7' }], result: '*' as const };
    const a = buildPgn({ ...base, initialFen: 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2N1PN2/PP2BPPP/R1BQ1RK1 b - - 3 10' });
    const b = buildPgn({ ...base, initialFen: 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2N1PN2/PP2BPPP/R1BQ1RK1 b - - 5 12' });
    expect(readGame(a).id).not.toBe(readGame(b).id);
  });

  it('protege aspas nos nomes', () => {
    expect(buildPgn({ ...dados, white: 'O"Brien' })).toContain('[White "O\\"Brien"]');
  });
});
