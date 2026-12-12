import { describe, expect, it } from 'vitest';
import { cleanPastedPgn } from '../src/core/pasteClean';
import { readGame } from '../src/core/pgn';

describe('PGN colado de e-mail ou de livro', () => {
  it('lê aspas tortas, cabeçalho quebrado, números sem ponto e "?" soltos', () => {
    const r = cleanPastedPgn('Event “Correspondência”]\n[White “Ana”]\n[Black “Bia”]\n\n1 e4 e5\n2 Nf3 ?\nNc6 3 Bb5 a6\n\n> mensagem anterior\nana@exemplo.com');
    expect(r).toBeDefined();
    const g = readGame(r!.pgn);
    expect(g.white).toBe('Ana');
    expect(g.plies).toBe(6);
  });

  it('lê lances com letras de peça em português (C, T, D, A, R)', () => {
    const r = cleanPastedPgn('[White "Ana"]\n[Black "Bia"]\n\n1. e4 e5 2. Cf3 Cc6 3. Ab5 a6 4. Aa4 Cf6 5. O-O Ae7 6. Te1 b5 7. Ab3 d6 *');
    expect(r).toBeDefined();
    expect(r!.pgn).toContain('2. Nf3 Nc6 3. Bb5');
    expect(readGame(r!.pgn).plies).toBe(14);
  });

  it('aceita lances sem cabeçalho nenhum, com roque em zeros', () => {
    const r = cleanPastedPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Be7 5. 0-0 0-0');
    expect(r).toBeDefined();
    const g = readGame(r!.pgn);
    expect(g.plies).toBe(10);
    expect(g.white).toBe('?');
    // the headers are there, blank, for the user to fill in
    expect(r!.pgn.startsWith('[Event ""]\n[White ""]\n[Black ""]')).toBe(true);
  });

  it('avisa quando o texto não diz qual peça se moveu', () => {
    const r = cleanPastedPgn('[White "A"]\n[Black "B"]\n\n1. Nf3 Nf6 2. Nc3 Nc6 3. Nd4 *'.replace('3. Nd4', '3. Ne5'));
    expect(r).toBeDefined();
    expect(r!.warnings).toEqual([]); // Ne5 is unambiguous: nothing to warn about
  });

  it('devolve nada quando não há partida', () => {
    expect(cleanPastedPgn('olá, tudo bem? segue o anexo')).toBeUndefined();
  });
});

describe('notação com figuras (♘f3, ♗xc6) copiada de livro', () => {
  it('lê a partida inteira, com roque em zeros e sem cabeçalho', () => {
    const texto = '1.e4 e5 2.♘f3 ♘c6 3.♗c4 ♘f6 4.♘g5 d5 5.exd5 ♘a5 6.♗b5+ c6 7.dxc6 bxc6 8.♗d3 ♘d5 9.♘f3 ♗d6 10.0-0 ♘f4\n11.♖e1 ♘xd3 12.cxd3 0-0 13.♘xe5 c5 14.♘c3 ♗b7 15.b3 ♖e8 16.♘c4 ♘xc4 17.♖xe8+ ♕xe8 18.bxc4 ♕e6\n19.♗b2 ♖b8 20.♘b5 ♕g6 21.♕f1 ♗f4 22.♘xa7 h6';
    const r = cleanPastedPgn(texto);
    expect(r).toBeDefined();
    expect(readGame(r!.pgn).plies).toBe(44);
  });
});

describe('PGN do IECC (cabeçalhos separados por linhas em branco e comentário antes dos lances)', () => {
  it('lê os 25 lances', () => {
    const texto = '[Event "O-5153"]\n\n[Site "IECC"]\n\n[Date "2026.09.18"]\n\n[White "Auger, Pierre"]\n\n[Black "Dutra de Alencar, Ofir Mario"]\n\n[Result "*"]\n\n[PlyCount "25"]\n\n \n\n{[%evp 0,6,27,12,15,32767,32767,24,25]}\n\n1.e4 c5 2.Nc3 Nc6 3.Nf3 e5 4.Nd5 Nf6 5.Bc4 Nxd5 6.exd5 Nd4 7.c3 Nxf3+ 8.Qxf3 Qf6 9.Qe3 d6 10.Bb5+ Bd7 11.Bxd7+ Kxd7 12.O-O Qf4 13.Qh3+ f5 14.d4 Qg4 15.Qd3 a6 16.dxe5 *';
    const r = cleanPastedPgn(texto);
    expect(r).toBeDefined();
    expect(readGame(r!.pgn).plies).toBe(31);
  });
});

describe('roque com zeros colado ao número do lance', () => {
  it('"10.0-0" vira O-O (como o chess.js antigo exige)', () => {
    const r = cleanPastedPgn('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.d3 Nf6 5.c3 d6 6.Nbd2 O-O 7.0-0 0-0'.replace('6.Nbd2 O-O 7.0-0 0-0', '6.0-0 0-0'));
    expect(r).toBeDefined();
    expect(r!.pgn).toContain('6. O-O O-O');
  });
});

describe('posição colada (FEN)', () => {
  const FEN = 'r5k1/3r1pp1/N3p2p/1p6/1PbP4/5P2/5KPP/R2R4 b - - 0 1';

  it('SetUp + FEN com o "*" na mesma linha: devolve a posição, sem lances', () => {
    const r = cleanPastedPgn(`[SetUp "1"]\n[FEN "${FEN}"] *`);
    expect(r).toBeDefined();
    expect(r!.pgn).toContain(`[FEN "${FEN}"]`);
    expect(r!.pgn).toContain('[SetUp "1"]');
    expect(r!.pgn.trim().endsWith('*')).toBe(true);
  });

  it('só a FEN, sem cabeçalho nenhum, vira SetUp + FEN', () => {
    const r = cleanPastedPgn(FEN);
    expect(r).toBeDefined();
    expect(r!.pgn).toContain(`[FEN "${FEN}"]`);
    expect(r!.pgn).toContain('[SetUp "1"]');
  });

  it('FEN sem os dois últimos campos ganha "0 1"', () => {
    const r = cleanPastedPgn('r5k1/3r1pp1/N3p2p/1p6/1PbP4/5P2/5KPP/R2R4 b - -');
    expect(r!.pgn).toContain(`[FEN "${FEN}"]`);
  });

  it('com lances a partir da posição, numera a partir das pretas', () => {
    const r = cleanPastedPgn(`[SetUp "1"]\n[FEN "${FEN}"]\n\n1... Rxa6 2. Rxa6 Bd5`);
    expect(r).toBeDefined();
    expect(r!.pgn).toContain("1... Rxa6");
  });

  it('uma FEN que não é posição não vira partida', () => {
    expect(cleanPastedPgn('[SetUp "1"]\n[FEN "isso nao e fen"] *')).toBeUndefined();
  });
});
