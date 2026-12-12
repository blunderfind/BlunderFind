import { describe, expect, it } from 'vitest';
import { whatIf } from '../src/core/whatIf';
import type { ProfileGame } from '../src/core/profile';

const games = (n: number, over: Partial<ProfileGame>): ProfileGame[] =>
  Array.from({ length: n }, () => ({ result: 'loss', peak: 0, opponentElo: 1450, ...over }) as ProfileGame);

describe('what if you converted more', () => {
  // 2120 games: 375 wins and 499 losses from a big advantage, 6 other wins, 90 draws
  const all = [
    ...games(375, { result: 'win', peak: 400 }),
    ...games(499, { peak: 400 }),
    ...games(6, { result: 'win' }),
    ...games(90, { result: 'draw' }),
    ...games(1150, {}),
  ];

  it('estimates the score and the strength for more conversion', () => {
    const r = whatIf(all)!;
    expect(r.ahead).toBe(874);
    expect(r.today.score).toBeCloseTo(0.201, 3);
    expect(r.today.strength).toBe(1210);
    expect(r.better.conversion).toBeCloseTo(0.509, 3);
    expect(r.better.strength - r.today.strength).toBeGreaterThan(30);
    expect(r.target).toBe(1300);
    expect(r.needed!.conversion).toBeGreaterThan(0.6);
    expect(r.needed!.strength).toBe(1300);
  });

  it('uses the goal the user picked, while it is above today’s strength', () => {
    const r = whatIf(all, 1500)!;
    expect(r.target).toBe(1500);
    expect(r.options).toEqual([1300, 1400, 1500, 1600, 1700, 1800]);
    expect(r.needed === undefined || r.needed.conversion > whatIf(all, 1300)!.needed!.conversion).toBe(true);
    expect(whatIf(all, 1000)!.target).toBe(1300); // already passed: back to the next hundred
  });

  it('says nothing with few games', () => {
    expect(whatIf(all.slice(0, 40))).toBeUndefined();
  });
});
