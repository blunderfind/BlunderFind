import { describe, expect, it } from 'vitest';
import { chanceOf, closestMaia, isSeeable, parsePolicy } from '../src/core/seeable';

describe('errors you could have seen', () => {
  it('reads the chance of each move from Lc0, castling included', () => {
    const p = parsePolicy([
      'info string e2e4  (322 ) N:       0 (+ 0) (P: 50.22%) (WL:  -.-----)',
      'info string e1h1  (100 ) N:       0 (+ 0) (P:  3.10%) (WL:  -.-----)',
      'info string node  (  20) N:       1 (+ 0) (P:  0.00%) (WL:  0.04017)',
      'bestmove e2e4',
    ]);
    expect(chanceOf(p, 'e2e4')).toBe(50.22);
    expect(chanceOf(p, 'e1g1')).toBe(3.1);
    expect(chanceOf(p, 'a2a3')).toBeUndefined();
  });

  it('needs a rare move played and a natural best move', () => {
    expect(isSeeable(0.34, 97)).toBe(true);
    expect(isSeeable(20, 60)).toBe(false);
    expect(isSeeable(1, 12)).toBe(false);
    expect(isSeeable(undefined, 90)).toBe(false);
  });

  it('chooses the Maia closest to the rating', () => {
    const engines = [{ name: 'Stockfish 19', family: 'stockfish' }, { name: 'Maia 1500', family: 'maia' }, { name: 'Maia 1100', family: 'maia' }];
    expect(closestMaia(engines, 1019)?.level).toBe(1100);
    expect(closestMaia(engines, 1700)?.level).toBe(1500);
    expect(closestMaia(engines.slice(0, 1), 1500)).toBeUndefined();
  });
});
