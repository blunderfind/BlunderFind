import { describe, expect, it } from 'vitest';
import { readOpponent } from '../src/core/opponent';
import type { GameDetail, MoveDetail } from '../src/core/gameDetail';

function mv(ply: number, over: Partial<MoveDetail> = {}): MoveDetail {
  const number = Math.floor((ply + 1) / 2);
  return {
    ply,
    number,
    side: ply % 2 === 1 ? 'white' : 'black',
    san: 'Nf3',
    uci: 'g1f3',
    fen: '',
    nags: [],
    evalBefore: { cp: 0 },
    loss: 10,
    rank: 1,
    ...over,
  } as MoveDetail;
}

const game = (moves: MoveDetail[], source: 'analise' | 'pgn' = 'analise'): GameDetail => ({ moves, evaluationSource: source }) as unknown as GameDetail;

describe('opponent reading', () => {
  const quiet = Array.from({ length: 80 }, (_, i) => mv(i + 1));

  it('finds a serious mistake of the opponent, and says whether it was late', () => {
    // ply 62 is Black's 31st move
    const moves = quiet.map((m) => (m.ply === 62 ? { ...m, loss: 400, san: 'Qxd5' } : m));
    const r = readOpponent(game(moves), 'white');
    expect(r.verdict).toBe('human_signs');
    expect(r.opponent.serious).toHaveLength(1);
    expect(r.opponent.serious[0]).toMatchObject({ number: '31...', san: 'Qxd5', loss: 400, late: true });
    expect(r.me.serious).toHaveLength(0);
  });

  it('does not count a mistake in a position that was already lost', () => {
    const moves = quiet.map((m) => (m.ply === 62 ? { ...m, loss: 400, evalBefore: { cp: 900 } } : m)); // Black was 9 pawns down
    expect(readOpponent(game(moves), 'white').verdict).toBe('nothing');
  });

  it('says nothing when there is no mistake, and nothing without the app analysis', () => {
    expect(readOpponent(game(quiet), 'white').verdict).toBe('nothing');
    expect(readOpponent(game(quiet, 'pgn'), 'white').verdict).toBe('no_analysis');
    expect(readOpponent(game(quiet.slice(0, 24)), 'white').verdict).toBe('too_short');
  });

  it('measures the engine matches and the time spread', () => {
    const moves = quiet.map((m) => (m.side === 'black' ? { ...m, rank: m.ply % 4 === 0 ? 1 : 5, spentMs: 6000 + (m.ply % 3) * 200 } : { ...m, spentMs: m.ply * 300 }));
    const r = readOpponent(game(moves), 'white');
    expect(r.opponent.top1).toBe(50);
    expect(r.opponent.top3).toBe(50);
    expect(r.evenTime).toBe(true);
    expect(r.me.spread).toBeGreaterThan(0.3);
  });
});
