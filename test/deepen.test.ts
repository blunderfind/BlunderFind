import { describe, expect, it } from 'vitest';
import { applyAnalysis, type AnalyzedPosition, type SavedAnalysis } from '../src/core/analysis';
import { criticalForDeepening, deepVerdict } from '../src/core/deep';
import { detailGame } from '../src/core/gameDetail';

const pos = (uci: string, cp: number): AnalyzedPosition => ({ lines: [{ uci, cp }] });
const pgn = '[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *';

/** 1...e5 loses 370 cp (the engine preferred Nf6); every other move is the engine's choice, so it loses nothing. */
const base = (): SavedAnalysis => ({
  version: 1,
  engineId: 'sf',
  engineName: 'Stockfish',
  limit: { depth: 14 },
  multipv: 1,
  createdAt: '',
  positions: [pos('e2e4', 20), pos('g8f6', 20), pos('g1f3', 350), pos('b8c6', -340), pos('f1b5', 330), pos('a7a6', -330), pos('b5a4', 320)],
});

describe('deepening the critical moves', () => {
  it('picks the moves that lost a pawn or more, in game order', () => {
    const d = applyAnalysis(detailGame(pgn), base());
    expect(d.moves.map((m) => m.loss ?? 0)).toEqual([0, 370, 0, 0, 0, 0]);
    expect(criticalForDeepening(d)).toEqual([2]);
  });

  it('with too many, keeps the biggest losses and returns them in game order', () => {
    const d = applyAnalysis(detailGame(pgn), base());
    d.moves[0]!.loss = 150;
    d.moves[2]!.loss = 500;
    d.moves[4]!.loss = 120;
    expect(criticalForDeepening(d, 2)).toEqual([2, 3]);
  });

  it('a deeper reading is attached to the move and the first reading stays as it was', () => {
    const a = base();
    // at the deeper search the same move loses only 50 cp, and the engine prefers Nf6
    a.deep = { '2': { depth: 22, before: pos('g8f6', 30), after: pos('g1f3', 20) } };
    const d = applyAnalysis(detailGame(pgn), a);
    const m = d.moves[1]!;
    expect(m.loss).toBe(370);
    expect(m.deep).toMatchObject({ depth: 22, loss: 50, best: 'Nf6' });
    expect(d.moves[0]!.deep).toBeUndefined();
  });

  it('a game with nothing to deepen returns no plies', () => {
    const a = base();
    a.positions[2] = pos('g1f3', -20); // after 1...e5 White is slightly worse: nothing was lost
    const d = applyAnalysis(detailGame(pgn), a);
    expect(criticalForDeepening(d)).toEqual([]);
  });

  it('compares the deeper reading with the first one', () => {
    const a = base();
    a.deep = { '2': { depth: 22, before: pos('g8f6', 30), after: pos('g1f3', 20) } };
    const m = applyAnalysis(detailGame(pgn), a).moves[1]!;
    expect(deepVerdict(m)).toBe('milder'); // 370 cp at the first depth, 50 cp at the deeper one
    m.deep!.loss = 400;
    expect(deepVerdict(m)).toBe('same');
    m.deep!.loss = 700;
    expect(deepVerdict(m)).toBe('harsher');
    m.deep!.loss = 150;
    expect(deepVerdict(m)).toBe('smaller');
    expect(deepVerdict(applyAnalysis(detailGame(pgn), base()).moves[0]!)).toBeUndefined();
  });
});
