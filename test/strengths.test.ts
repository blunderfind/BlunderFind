import { describe, expect, it } from 'vitest';
import { gaps, strengths } from '../src/core/strengths';
import type { ProfileGame } from '../src/core/profile';

const game = (over: Partial<ProfileGame>): ProfileGame =>
  ({ id: 'a', result: 'loss', moves: 30, avgLoss: 50, blunders: 1, peak: 0, myElo: 1000, opponentElo: 1000, ...over }) as ProfileGame;

describe('strengths', () => {
  it('counts what went well, and out of how many', () => {
    const r = strengths([
      game({ id: 'a', result: 'win', opponentElo: 1500, peak: 400, blunders: 0, chances: { given: 3, wasted: 1 } }),
      game({ id: 'b', opponentElo: 1500, peak: 500, chances: { given: 1, wasted: 1 } }),
    ]);
    expect(r).toEqual([
      { id: 'chances', count: 2, of: 4, ids: ['a'] },
      { id: 'stronger', count: 1, of: 2, ids: ['a'] },
      { id: 'converted', count: 1, of: 2, ids: ['a'] },
      { id: 'clean', count: 1, of: 2, ids: ['a'] },
    ]);
  });

  it('splits what was missed by the kind of mistake', () => {
    const lost = game({ id: 'b', peak: 500, decisive: { ply: 9, number: '5.', san: 'Qh5', loss: 400, mistakeType: { key: 'tactic' } as never } });
    const r = gaps([lost, game({ id: 'c', peak: 400, blunders: 0 })]);
    const converted = r.find((g) => g.id === 'converted')!;
    expect(converted.total).toBe(2);
    expect(converted.kinds.map((k) => [k.kind, k.count])).toEqual([['tactic', 1], ['none', 1]]);
  });

  it('shows no card when there is nothing to count', () => {
    expect(strengths([game({})])).toEqual([]);
  });
});
