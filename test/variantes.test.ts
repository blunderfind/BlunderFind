import { describe, expect, it } from 'vitest';
import { detailGame } from '../src/core/gameDetail';

const marshall = `[Site "Monte Carlo"]
[Date "1903"]
[White "Marshall"]
[Black "Maroczy"]
[Result "0-1"]
[SetUp "1"]
[FEN "r1b2r1k/pp4pp/2n5/2q5/2B2p2/4PN2/P1Q2PPP/2R2RK1 w - - 0 18"]

18. Qe4 fxe3 19. Bd5 {O bispo bloqueia a dama preta.} exf2+ 20. Kh1 Qa3! 21. Bxc6 (21. Nh4 Qxc1 22. Ng6+ hxg6 23. Qh4+ Qh6) 21... bxc6 22. Qxc6?? (22. Rxc6 Bb7 23. Ng5 g6 24. Qd4+ Kg8 25. Rc7) 22... Ba6 23. Rc3 Bxf1 24. Nd2 (24. Rxa3 Be2) 24... Qa6 25. Qe4 Bd3 0-1`;

const lagno = `[White "Lagno"]
[Black "Negi"]
[SetUp "1"]
[FEN "6k1/2qb1ppp/4rn2/pp2pNB1/1bn1P3/1Q3B2/2P2PPP/R2R2K1 w - b6 0 26"]

26. Bxf6 Rxf6 (26... gxf6 27. Bh5 Kf8 (27... Bf8 28. Qg3+ Kh8 29. Bxf7) 28. Qg3 Ke8 29. Qg8+ Bf8 30. Qxf7+ Kd8 31. Qxf8+ Re8 32. Qxe8#) 27. Qxb4 axb4 (27... Rxf5 28. exf5 axb4 29. Rxd7) 28. Ra8+ (28. Rxd7 Qb8 29. Rad1) 28... Bc8 29. Rxc8+ Qxc8 30. Ne7+ Kf8 31. Nxc8 Ke8 32. Be2 *`;

describe('variantes do PGN', () => {
  it('a linha principal continua igual, e a variante fica presa ao lance que ela substitui', () => {
    const d = detailGame(marshall);
    expect(d.moves.map((m) => m.san).join(' ')).toBe('Qe4 fxe3 Bd5 exf2+ Kh1 Qa3 Bxc6 bxc6 Qxc6 Ba6 Rc3 Bxf1 Nd2 Qa6 Qe4 Bd3');
    const bxc6 = d.moves.find((m) => m.san === 'Bxc6')!;
    expect(bxc6.variations).toHaveLength(1);
    const v = bxc6.variations![0]!;
    expect(v.moves.map((m) => m.san)).toEqual(['Nh4', 'Qxc1', 'Ng6+', 'hxg6', 'Qh4+', 'Qh6']);
    expect(v.moves[0]).toMatchObject({ number: 21, side: 'white' });
    expect(v.moves[1]).toMatchObject({ number: 21, side: 'black' });
    expect(v.moves[2]).toMatchObject({ number: 22, side: 'white' });
    // a variante parte da posição ANTES de Bxc6, não depois
    const antes = d.moves.find((m) => m.san === 'Qa3')!.fen;
    expect(antes.split(' ')[1]).toBe('w');
    expect(v.moves[0]!.fen).not.toBe(bxc6.fen);
  });

  it('o comentário em português com acento entra no lance, e o ?? fica como símbolo', () => {
    const d = detailGame(marshall);
    expect(d.moves.find((m) => m.san === 'Bd5')!.comment).toBe('O bispo bloqueia a dama preta.');
    expect(d.moves.find((m) => m.san === 'Qxc6')!.nags).toContain(4);
  });

  it('variantes dentro de variantes (aninhadas) e a numeração de quem começa de uma posição', () => {
    const d = detailGame(lagno);
    const rxf6 = d.moves[1]!;
    expect(rxf6.san).toBe('Rxf6');
    const v = rxf6.variations![0]!;
    expect(v.moves[0]).toMatchObject({ san: 'gxf6', number: 26, side: 'black' });
    const kf8 = v.moves.find((m) => m.san === 'Kf8')!;
    expect(kf8.variations![0]!.moves.map((m) => m.san)).toEqual(['Bf8', 'Qg3+', 'Kh8', 'Bxf7']);
    expect(v.moves.at(-1)!.san).toBe('Qxe8#');
  });

  it('uma variante com lance ilegal é cortada ali e não derruba a partida', () => {
    const d = detailGame(`1. e4 e5 (1... c5 2. Ke5 Nf6) 2. Nf3 *`);
    expect(d.moves).toHaveLength(3);
    expect(d.moves[1]!.variations![0]!.moves.map((m) => m.san)).toEqual(['c5']);
  });

  it('parêntese sem lance antes, vazio ou sem fechar não quebra', () => {
    expect(() => detailGame(`(1. d4) 1. e4 e5 () 2. Nf3 (2. Nc3`)).not.toThrow();
    const d = detailGame(`1. e4 e5 2. Nf3 (2. Nc3 Nf6`);
    expect(d.moves[2]!.variations![0]!.moves.map((m) => m.san)).toEqual(['Nc3', 'Nf6']);
  });

  it('um PGN hostil não cria árvore gigante', () => {
    const fundo = '(1. e4 '.repeat(50) + ')'.repeat(50);
    const d = detailGame(`1. d4 ${fundo} d5 *`);
    expect(d.moves.length).toBe(2);
    const muitas = Array.from({ length: 200 }, () => '(1. e4)').join(' ');
    expect(detailGame(`1. d4 ${muitas} d5 *`).moves[0]!.variations!.length).toBeLessThanOrEqual(12);
  });
});

import { reasonOut } from '../src/core/preview';
import { partRecord } from '../src/core/previewReading';

describe('partidas de estudo não são "curtas demais"', () => {
  const filtro = { minMoves: 10 };
  it('com FEN ou com variantes entra; uma partida curta comum continua sendo cortada', () => {
    expect(reasonOut(partRecord(marshall), filtro)).toBeNull();
    expect(reasonOut(partRecord(`1. e4 e5 2. Nf3 (2. Nc3 Nf6) 2... Nc6 *`), filtro)).toBeNull();
    expect(reasonOut(partRecord(`1. e4 e5 2. Nf3 Nc6 { (um comentário) } *`), filtro)).toBe('curta');
    expect(reasonOut(partRecord(`[Event "x"]\n\n1. e4 e5 2. Nf3 Nc6 *`), filtro)).toBe('curta');
  });
});

import { isStudy, readGame } from '../src/core/pgn';
import { Library } from '../src/core/library';
import { pickRecent } from '../src/core/selection';

describe('estudos (partidas comentadas por autores)', () => {
  const c = (n: string) => `{Comentário do autor ${n}: explica com calma, em linguagem simples, por que este lance é importante nesta posição.}`;
  const comentada = `[White "Autor"]\n[Black "Exemplo"]\n[Result "*"]\n\n1. e4 ${c('1')} e5 2. Nf3 ${c('2')} Nc6 3. Bb5 ${c('3')} (3. Bc4 Bc5) 3... a6 *`;
  const lagnoStudy = comentada.replace('Autor', 'Lagno');
  it('três comentários longos de pessoa marcam o estudo; variantes sozinhas não', () => {
    expect(readGame(comentada).study).toBe(true);
    expect(readGame(lagno).study).toBe(false); // só variantes, sem texto de autor
    // uma partida sua analisada pelo Lichess: variantes e frases do motor, nada de autor
    const lichess = `[White "eu"]\n[Black "ele"]\n[Result "1-0"]\n\n1. e4 { [%eval 0.2] } e5 { [%eval 0.3] } 2. Nf3 { [%eval 0.2] } Nc6 3. Bc4 { Inaccuracy. Nc3 was best. } (3. Nc3 Nf6) 3... Bc5 { Mistake. d3 was best, to keep the position calm for the next moves. } (3... Nf6 4. d3) 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Bxc3 9. d5 Bf6 10. Re1 Ne7 11. Rxe4 d6 12. Bg5 Bxg5 13. Nxg5 h6 14. Qh5 1-0`;
    expect(readGame(lichess).study).toBe(false);
    expect(isStudy({ StudyName: 'x' }, '1. e4 e5')).toBe(true);
    expect(isStudy({}, '1. e4 { um comentário curto } e5 { outro } 2. Nf3 { mais um }')).toBe(false);
  });

  it('o resumo da lista marca o estudo e dá o título; e ele fica fora da seleção para análise', async () => {
    const lib = new Library();
    await lib.importTextAsync(`${comentada}\n\n${lagnoStudy}\n\n[White "a"]\n[Black "b"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7 12. Bc2 Re8 13. Nf1 Bf8 1-0`, {});
    const lista = lib.list();
    expect(lista).toHaveLength(3);
    const estudos = lista.filter((p) => p.study);
    expect(estudos).toHaveLength(2);
    expect(lista.filter((p) => !p.study)).toHaveLength(1);
    const escolhidas = pickRecent(lista, 10, false, () => null);
    expect(escolhidas).toHaveLength(1);
    expect(estudos.some((e) => escolhidas.includes(e.id))).toBe(false);
  });
});
