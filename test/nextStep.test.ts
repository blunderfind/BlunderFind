import { describe, expect, it } from 'vitest';
import { nextStep, todaysPractice } from '../src/core/nextStep';
import type { ProfileGame } from '../src/core/profile';

const game = (id: string, key: string, over: Partial<ProfileGame> = {}): ProfileGame =>
  ({
    id, result: 'loss', peak: 400, peakPly: 20, moves: 30, avgLoss: 50, blunders: 1, date: `2026.10.0${id.length}`, source: 'analise', opponent: id,
    decisive: { ply: 30, number: '15.', san: 'Qh5', loss: 400, mistakeType: { key } as never },
    ...over,
  }) as ProfileGame;

describe('do this next', () => {
  it('takes the most common mistake of the advantages not won, and the games where it gave the advantage away', () => {
    const r = nextStep([
      game('a', 'tactic'),
      game('bb', 'tactic', { decisive: { ply: 9, number: '5.', san: 'a3', loss: 300, mistakeType: { key: 'tactic' } as never } }),
      game('ccc', 'loose_piece'),
      game('dddd', 'tactic', { result: 'win' }),
    ], 'green')!;
    expect(r.kind).toBe('tactic');
    expect(r.share).toBe(67);
    expect(r.games.map((g) => g.id)).toEqual(['a']);
  });

  it('says nothing when there is no advantage that got away', () => {
    expect(nextStep([game('a', 'tactic', { result: 'win' })], 'green')).toBeUndefined();
    expect(nextStep([game('a', 'tactic', { lossByOneMove: false })], 'red')).toBeUndefined();
  });

  it('on the red side, takes the most common mistake of the losses decided by one move', () => {
    const r = nextStep([game('a', 'loose_piece', { lossByOneMove: true, peak: 0 }), game('bb', 'loose_piece', { lossByOneMove: true }), game('ccc', 'tactic', { lossByOneMove: true }), game('dddd', 'tactic')], 'red')!;
    expect(r.kind).toBe('loose_piece');
    expect(r.share).toBe(67);
    expect(r.games.map((g) => g.id)).toEqual(['bb', 'a']);
  });

  it('keeps the same three all day and moves on the next day, only past the ones opened', () => {
    const pool = ['1', '2', '3', '4', '5', '6'];
    const monday = todaysPractice(pool, undefined, 'mon');
    expect(monday.ids).toEqual(['1', '2', '3']);
    const later = todaysPractice(pool, { ...monday, opened: ['1', '2'] }, 'mon');
    expect(later.ids).toEqual(['1', '2', '3']);
    expect(todaysPractice(pool, later, 'tue').ids).toEqual(['3', '4', '5']);
    expect(todaysPractice(['1', '2'], later, 'tue').ids).toEqual(['1', '2']); // ran out: start over
  });
});
