import { mensagemEm } from './message';
import { describe, expect, it } from 'vitest';
import { Library } from '../src/core/library';
import { splitPgn, movesWithoutComments, readGame, readGames } from '../src/core/pgn';

const LICHESS = `[Event "Rated Blitz game"]
[Site "https://lichess.org/abcd1234"]
[Date "2026.10.01"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]
[UTCDate "2026.10.01"]

1. e4 { [%eval 0.2] } e5 { [%eval 0.3] } 2. Nf3 { [%eval 0.25] } Nc6 { [%eval 0.3] } 3. Bb5 1-0
`;

const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.10.02"]
[White "Carol"]
[Black "Dave"]
[Result "1/2-1/2"]
[Link "https://www.chess.com/game/live/123"]

1. d4 d5 2. c4 e6 1/2-1/2
`;

const LUCAS = `[Event "Maia"]
[Site "Lucas Chess"]
[Date "2026.10.03"]
[White "Manoale62"]
[Black "Maia 1600"]
[Result "0-1"]
[Annotator "Lucas Chess R6"]

1. e4 c5 2. Nf3 Nc6 0-1
`;

describe('dividirPgn', () => {
  it('separa várias partidas pelo cabeçalho', () => {
    expect(splitPgn(`${LICHESS}\n\n${CHESSCOM}\n\n${LUCAS}`)).toHaveLength(3);
  });

  it('aceita BOM e quebras de linha do Windows', () => {
    const texto = '﻿' + `${LICHESS}\r\n\r\n${CHESSCOM}`.replace(/\n/g, '\r\n');
    expect(splitPgn(texto)).toHaveLength(2);
  });

  it('ignora texto vazio', () => {
    expect(splitPgn('  \n\n ')).toHaveLength(0);
  });
});

describe('lerPartida', () => {
  it('lê cabeçalhos, lances e avaliações embutidas', () => {
    const p = readGame(splitPgn(LICHESS)[0]!);
    expect(p.white).toBe('Alice');
    expect(p.black).toBe('Bob');
    expect(p.result).toBe('1-0');
    expect(p.plies).toBe(5);
    expect(p.evals).toBe(4);
    expect(p.origin).toBe('lichess');
  });

  it('reconhece Chess.com pelo Link e Lucas pelo Annotator', () => {
    expect(readGame(CHESSCOM).origin).toBe('chesscom');
    expect(readGame(LUCAS).origin).toBe('lucas');
    // the app's old name is still valid for the games played before the rename
    for (const site of ['BlunderFind', 'Manoale Chess']) {
      expect(readGame(`[Site "${site}"]
[White "a"]
[Black "b"]
[Result "1-0"]

1. e4 e5 1-0`).origin).toBe('blunderfind');
    }
  });

  it('rejeita lance ilegal', () => {
    const falha = () => readGame('[White "A"]\n[Black "B"]\n\n1. e4 e4 *');
    expect(mensagemEm(falha)).toMatch(/ilegal/);
    expect(mensagemEm(falha, 'en')).toMatch(/illegal move/);
  });

  it('aceita etiquetas personalizadas (caso real que quebrava o chess.js)', () => {
    const pgn = `[Event "Escada Maia"]
[White "Manoale62"]
[Black "Maia-1100"]
[Result "0-1"]
[ChessLogTop3 "me:1/7,op:4/7;me:0/0,op:0/0;me:0/0,op:0/0;me:0/0,op:0/0"]
[ChessLogSugestao "Peças soltas|b4: o peão em b4 estava sem defesa / a3: erro"]

1. c4 { [%eval 0.12] } 1... e5 { [%eval 0.18] } 2. Nc3 e4 0-1`;
    const p = readGame(pgn);
    expect(p.plies).toBe(4);
    expect(p.headers['ChessLogTop3']).toContain('me:1/7');
  });

  it('desfaz aspas escapadas nos valores das etiquetas', () => {
    const p = readGame('[White "O\\"Brien"]\n[Black "B"]\n\n1. e4 e5 *');
    expect(p.white).toBe('O"Brien');
  });

  it('recusa variantes que o app ainda não entende', () => {
    expect(mensagemEm(() => readGame('[Variant "Crazyhouse"]\n\n1. e4 e5 *'))).toMatch(/variante não suportada: Crazyhouse/);
    expect(mensagemEm(() => readGame('[Variant "Crazyhouse"]\n\n1. e4 e5 *'), 'en')).toMatch(/unsupported variant: Crazyhouse/);
  });

  it('lê partidas que começam de uma posição (FEN)', () => {
    const pgn = '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 Kd7 *';
    expect(readGame(pgn).plies).toBe(2);
  });
});

describe('lerPartidas', () => {
  it('uma partida ruim não derruba as outras', () => {
    const ruim = '[Event "x"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e4 *';
    const r = readGames(`${LICHESS}\n\n${ruim}\n\n${CHESSCOM}`);
    expect(r.games).toHaveLength(2);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]?.index).toBe(2);
  });
});

describe('Biblioteca', () => {
  it('não duplica ao importar de novo', () => {
    const b = new Library();
    const a = b.importText(`${LICHESS}\n\n${CHESSCOM}`);
    expect(a).toMatchObject({ read: 2, added: 2, duplicates: 0 });
    const c = b.importText(`${CHESSCOM}\n\n${LUCAS}`);
    expect(c).toMatchObject({ read: 2, added: 1, duplicates: 1 });
    expect(b.size).toBe(3);
  });

  it('lista da mais recente para a mais antiga', () => {
    const b = new Library();
    b.importText(`${LICHESS}\n\n${CHESSCOM}\n\n${LUCAS}`);
    expect(b.list().map((p) => p.date)).toEqual(['2026.10.03', '2026.10.02', '2026.10.01']);
  });
});

describe('export real do Lichess (o que o site escreve de verdade)', () => {
  it('lê partidas com dois comentários seguidos e comentário final, que o chess.js recusava', () => {
    const pgn =
      '[Event "Hourly Rapid Arena"]\n[Site "https://lichess.org/game/2I95VDFa"]\n[Date "2026.10.30"]\n[White "agamk20"]\n[Black "Manoale62"]\n[Result "1-0"]\n[GameId "2I95VDFa"]\n[UTCDate "2026.10.30"]\n[UTCTime "12:58:27"]\n[TimeControl "600+0"]\n\n' +
      '1. e4 { [%clk 0:10:00] } 1... c5 { [%clk 0:10:00] } 2. Nf3 { [%clk 0:09:59] } 2... Nc6 { [%clk 0:09:59] } 3. d4 { [%clk 0:09:58] } { B32 Sicilian Defense: Open } 3... cxd4 { [%clk 0:09:57] } { Black resigns. } 1-0\n';
    const p = readGame(pgn);
    expect(p.plies).toBe(6);
    expect(p.origin).toBe('lichess');
    expect(movesWithoutComments('1. e4! { x } { y } ( 1. d4 { z } ) $2 e5?? ; resto\n2. Nf3 1-0')).toBe('1. e4 e5 2. Nf3 1-0');
  });
});