import { describe, expect, it } from 'vitest';
import { applyAnalysis, type SavedAnalysis, type AnalyzedPosition } from '../src/core/analysis';
import { detailGame } from '../src/core/gameDetail';
import { createTranslator, say, type Language } from '../src/core/i18n';
import { timeBand, sidePoints, summarizeGame, type FullSummary } from '../src/core/report';

/** The general comment in the requested language (the core returns sentences still without a language). */
const frases = (r: FullSummary, idioma: Language = 'pt'): string[] => r.text.map((par) => par.map((f) => say(createTranslator(idioma, undefined, 'en'), f)).join(' '));
const tudo = (r: FullSummary, idioma: Language = 'pt'): string => frases(r, idioma).join(' ');

const pos = (uci: string, cp: number): AnalyzedPosition => ({ lines: [{ uci, cp }] });

/** Scholar's mate: Black (you) goes wrong with 3...Nf6?? and gets mated. */
function pastor(): ReturnType<typeof applyAnalysis> {
  const d = detailGame(
    '[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n[Termination "Xeque-mate"]\n[TimeControl "600+6"]\n\n' +
      '1. e4 { [%clk 0:10:04] } e5 { [%clk 0:10:03] } 2. Qh5 { [%clk 0:10:08] } Nc6 { [%clk 0:10:02] } ' +
      '3. Bc4 { [%clk 0:10:11] } Nf6 { [%clk 0:10:00] } 4. Qxf7# { [%clk 0:10:15] } 1-0',
  );
  const a: SavedAnalysis = {
    version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '',
    positions: [
      { lines: [{ uci: 'e2e4', cp: 30 }, { uci: 'd2d4', cp: 28 }, { uci: 'g1f3', cp: 25 }] },
      { lines: [{ uci: 'e7e5', cp: -30 }, { uci: 'c7c5', cp: -35 }] },
      pos('g1f3', 25),
      pos('b8c6', -10),
      pos('f1c4', 30),
      { lines: [{ uci: 'g7g6', cp: -40 }, { uci: 'd8e7', cp: -45 }] }, // after 3.Bc4: Black to move
      { lines: [{ uci: 'd1f7', mate: 1 }] }, // after 3...Nf6??: White gives mate in 1
      { lines: [], terminal: 'mate' },
    ],
  };
  return applyAnalysis(d, a);
}

describe('resumirPartida', () => {
  const d = pastor();
  const r = summarizeGame(d, { white: 'Ana', black: 'Manoale62' }, ['Manoale62'])!;

  it('partida sem nenhuma avaliação não tem resumo', () => {
    expect(summarizeGame(detailGame('[White "A"]\n[Black "B"]\n\n1. e4 e5 *'), { white: 'A', black: 'B' }, [])).toBeNull();
  });

  it('com a análise do app o resumo é completo (top-N disponível)', () => {
    expect(r.source).toBe('analise');
    expect(r.topNDisponivel).toBe(true);
  });

  it('descobre qual lado é seu pelos nomes', () => {
    expect(r.me).toBe('black');
    expect(summarizeGame(d, { white: 'Ana', black: 'Manoale62' }, ['Ana'])?.me).toBe('white');
    expect(summarizeGame(d, { white: 'Ana', black: 'Manoale62' }, [])?.me).toBeNull();
  });

  it('perda média, contagem de erros e top-3', () => {
    // Black: 1...e5 (0), 2...Nc6 (0), 3...Nf6?? (460: from -0.4 to mated, with the scores capped at 5 pawns) => average 153
    expect(r.black.avgLoss).toBe(153);
    expect(r.black.blunders).toBe(1);
    expect(r.black.moves).toBe(3);
    expect(r.black.topN.hits).toBe(2); // Nf6 was not among the engine's lines
    expect(r.white.avgLoss).toBeLessThan(r.black.avgLoss!);
  });

  it('o momento crítico é o lance que perdeu o jogo, com o melhor e o tempo gasto', () => {
    const c = r.black.criticalMoves[0]!;
    expect(c).toMatchObject({ san: 'Nf6', number: '3...', loss: 460, best: 'g6' });
    expect(c.spentMs).toBe(8000); // 10:02 -> 10:00 with a +6 s increment
  });

  it('a mudança no texto é em palavras e do ponto de vista de quem jogou, mesmo de pretas', () => {
    const c = r.black.criticalMoves[0]!;
    const t = tudo(r);
    // before: Black -0.4 (for them); after Nf6??: mate for White = -#1 for Black
    expect(t).toContain('Você estava um pouco pior e ficou perdendo, com mate do adversário em 1.');
    expect(t).not.toMatch(/peões|−#1/); // no machine numbers in the text
    expect(c.evalBefore).toMatchObject({ cp: 40 }); // stored from White's side
  });

  it('o término "normal" some e os de Lichess viram português', () => {
    const base = pastor();
    const normal = summarizeGame({ ...base, headers: { ...base.headers, Termination: 'Normal' } }, { white: 'Ana', black: 'Manoale62' }, ['Manoale62'])!;
    expect(frases(normal)[0]).toBe('Você jogou de pretas contra Ana e perdeu.');
    const tempo = summarizeGame({ ...base, headers: { ...base.headers, Termination: 'Time forfeit' } }, { white: 'Ana', black: 'Manoale62' }, ['Manoale62'])!;
    expect(frases(tempo)[0]).toContain('(tempo esgotado)');
    expect(frases(tempo, 'en')[0]).toContain('(time forfeit)');
  });

  it('precisão do lado que errou é bem menor', () => {
    expect(r.white.accuracy!).toBeGreaterThan(95);
    expect(r.black.accuracy!).toBeLessThan(r.white.accuracy!);
  });

  it('o texto fala com você e cita o lance decisivo', () => {
    const t = tudo(r);
    expect(t).toContain('Você jogou de pretas contra Ana e perdeu (xeque-mate)');
    expect(t).toContain('O lance que mais pesou foi 3...Nf6');
    expect(t).toContain('O melhor era g6');
    expect(t).toContain('Você gastou 8 s nele');
    expect(t).toMatch(/2 dos seus 3 lances/);
    expect(frases(r, 'en')[0]).toBe('You played Black against Ana and lost (xeque-mate).'); // the PGN termination we do not know stays as it came
    expect(tudo(r, 'en')).toContain('The move that weighed most was 3...Nf6. You were a bit worse and ended up losing, with the opponent mating in 1.');
  });

  it('sem os seus nomes o texto é neutro e dá a dica', () => {
    const neutro = summarizeGame(d, { white: 'Ana', black: 'Manoale62' }, [])!;
    expect(tudo(neutro)).toContain('Ana (brancas) contra Manoale62 (pretas)');
    expect(tudo(neutro)).toContain('Ajustes');
  });
});

describe('resumo básico a partir do [%eval] do PGN (sem engine)', () => {
  const pgn =
    '[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n\n' +
    '1. e4 { [%eval 0.2] } e5 { [%eval 0.2] } 2. Qh5 { [%eval 0.1] } Nc6 { [%eval 0.0] } ' +
    '3. Bc4 { [%eval 0.3] } Nf6 { [%eval #1] } 4. Qxf7# { [%eval #0] } 1-0';
  const d = detailGame(pgn);
  const r = summarizeGame(d, { white: 'Ana', black: 'Manoale62' }, ['Manoale62'])!;

  it('é marcado como básico e não finge ter top-N', () => {
    expect(d.evaluationSource).toBe('pgn');
    expect(r.source).toBe('pgn');
    expect(r.topNDisponivel).toBe(false);
    expect(tudo(r)).not.toMatch(/melhores opções/);
  });

  it('"#0" (mate já dado) vira vitória de quem jogou, e não derrota dele', () => {
    const ultimo = d.moves[6]!;
    expect(ultimo.evaluation).toMatchObject({ mate: 1, end: 'mate' });
  });

  it('perda pela queda da avaliação de quem jogou; o 1.º lance (sem avaliação anterior) fica fora das médias', () => {
    // Black: 1...e5 (0), 2...Nc6 (the evaluation even improved: 0), 3...Nf6?? (from -0.3 to a mate against: 970)
    expect(r.black.avgLoss).toBe(323);
    expect(r.black.blunders).toBe(1);
    // White: 1.e4 has no evaluation before it (it stays out); 2.Qh5 loses 10 (from +0.2 to +0.1); 3.Bc4 and 4.Qxf7#
    // lose nothing
    expect(r.white.moves).toBe(4);
    expect(r.white.avgLoss).toBe(3); // (10 + 0 + 0) / 3 lances medidos
  });

  it('o momento crítico aparece, sem inventar "o melhor era"', () => {
    const c = r.black.criticalMoves[0]!;
    expect(c).toMatchObject({ san: 'Nf6', number: '3...', loss: 970 });
    expect(c.best).toBeUndefined();
    const t = tudo(r);
    expect(t).toContain('O lance que mais pesou foi 3...Nf6');
    expect(t).not.toContain('O melhor era');
  });

  it('mate deixado escapar sai da própria sequência de avaliações', () => {
    const d2 = detailGame(
      '[White "Ana"]\n[Black "B"]\n[Result "1/2-1/2"]\n\n' +
        '1. e4 { [%eval 0.3] } e5 { [%eval #2] } 2. Nf3 { [%eval 0.4] } *',
    );
    // after 1...e5 White sees "mate in 2" (eval #2 for them); 2.Nf3 throws the mate away (back to +0.4)
    const r2 = summarizeGame(d2, { white: 'Ana', black: 'B' }, ['Ana'])!;
    expect(r2.white.missedMates[0]).toMatchObject({ san: 'Nf3', mateIn: 2, number: '2.' });
  });

  it('sem nenhuma avaliação não há resumo', () => {
    expect(summarizeGame(detailGame('[White "A"]\n[Black "B"]\n\n1. e4 e5 *'), { white: 'A', black: 'B' }, [])).toBeNull();
  });
});

describe('regras do relatório do Lucas', () => {
  it('lance em posição já perdida não é momento crítico', () => {
    const d = detailGame('[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 *');
    const a: SavedAnalysis = {
      version: 1, engineId: 'x', engineName: 'X', limit: { depth: 10 }, multipv: 1, createdAt: '',
      positions: [
        pos('e2e4', 30),
        pos('e7e5', -30),
        pos('g1f3', -800), // White was already lost (-800) and plays another, worse move
        pos('b8c6', -900),
      ],
    };
    const r = summarizeGame(applyAnalysis(d, a), { white: 'A', black: 'B' }, ['A'])!;
    expect(r.white.criticalMoves).toHaveLength(0);
  });

  it('mate deixado escapar aparece e vantagem não convertida é detectada', () => {
    const d = detailGame('[White "A"]\n[Black "B"]\n[Result "1/2-1/2"]\n\n1. e4 e5 2. Nf3 Nc6 *');
    const a: SavedAnalysis = {
      version: 1, engineId: 'x', engineName: 'X', limit: { depth: 10 }, multipv: 1, createdAt: '',
      positions: [
        { lines: [{ uci: 'e2e4', mate: 2 }] }, // White had a mate in 2 (synthetic)
        pos('e7e5', 400), // Black to move with +400: White is -400 after 1.e4?? (synthetic)
        pos('g1f3', 0),
        pos('b8c6', 0),
        pos('f1b5', 0),
      ],
    };
    // 1.e4 was the best (mate in 2) => it did not let it slip; we swap the move played from the best to another:
    a.positions[0] = { lines: [{ uci: 'd2d4', mate: 2 }] };
    a.positions[1] = pos('e7e5', 400);
    const r = summarizeGame(applyAnalysis(d, a), { white: 'A', black: 'B' }, ['A'])!;
    expect(r.white.missedMates[0]).toMatchObject({ san: 'e4', mateIn: 2, best: 'd4' });
    expect(tudo(r)).toContain('deixou escapar um mate em 2');
  });

  it('pontosDoLado converte para o ponto de vista de quem se pergunta', () => {
    expect(sidePoints({ cp: 120 }, 'white')).toBe(120);
    expect(sidePoints({ cp: 120 }, 'black')).toBe(-120);
    expect(sidePoints({ mate: -3 }, 'black')).toBe(1000);
    expect(sidePoints({ cp: 0, end: 'stalemate' }, 'white')).toBe(0);
  });
});

describe('faixas de tempo por lance', () => {
  /**
   * A long game (Ruy Lopez) with a clock and an evaluation on each move; only Black's last move is a serious mistake.
   */
  function partidaComRelogio(): string {
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Nb8', 'd4', 'Nbd7', 'Nbd2', 'Bb7', 'Bc2', 'Re8', 'Nf1', 'Bf8'];
    // seconds spent per Black move (Black's moves 11, 12 and 13: 1 s, 3 s and 23 s); the rest, 1 s
    const gasto = (ply: number): number => (ply === 24 ? 3 : ply === 26 ? 23 : 1);
    let brancas = 600;
    let pretas = 600;
    const relogio = (s: number) => `0:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    const mov = sans.map((san, i) => {
      const ply = i + 1;
      if (ply % 2 === 1) brancas -= gasto(ply);
      else pretas -= gasto(ply);
      const aval = ply === 26 ? 4.4 : 0.2;
      return `${ply % 2 === 1 ? `${(ply + 1) / 2}. ` : ''}${san} { [%eval ${aval}] [%clk ${relogio(ply % 2 === 1 ? brancas : pretas)}] }`;
    });
    return `[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n[TimeControl "600+0"]\n\n${mov.join(' ')} 1-0`;
  }

  it('divide por tempo gasto só os lances depois da abertura (do lance 11 em diante), com os erros graves e a perda', () => {
    const pgn = partidaComRelogio();
    const r = summarizeGame(detailGame(pgn), { white: 'Ana', black: 'Manoale62' }, ['Manoale62'])!;
    const f = r.black.pace.bands;
    expect(f.moves).toEqual([1, 1, 0, 1, 0]); // 1 s, 3 s and 23 s; the first 10 moves are left out
    expect(f.blunders).toEqual([0, 0, 0, 1, 0]); // the 23 s move was the serious mistake
    expect(f.loss[3]).toBeGreaterThanOrEqual(300);
    expect(r.black.pace.measured).toBe(3);
  });

  it('as faixas começam em 2, 4, 10 e 30 segundos', () => {
    expect(timeBand(1999)).toBe(0);
    expect(timeBand(2000)).toBe(1);
    expect(timeBand(30000)).toBe(4);
  });

  it('sem relógio, tudo zero', () => {
    const sem = partidaComRelogio().replace(/\[%clk [^\]]*\]/g, '');
    const r = summarizeGame(detailGame(sem), { white: 'Ana', black: 'Manoale62' }, ['Manoale62'])!;
    expect(r.black.pace.bands.moves).toEqual([0, 0, 0, 0, 0]);
    expect(r.black.pace.measured).toBe(0);
  });
});