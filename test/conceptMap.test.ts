import { describe, expect, it } from 'vitest';
import { conceptMap, stateOf, MIN_CHANCES } from '../src/core/conceptMap';
import type { ProfileGame } from '../src/core/profile';

const game = (over: Partial<ProfileGame>): ProfileGame => ({ id: 'a', result: 'win', lossByOneMove: false, ...over }) as ProfileGame;
const w = (extra: object) => ({ ply: 2, number: '1.', san: 'e4', given: 'x', ...extra });

describe('state of a concept', () => {
  it('never gives a verdict from few chances', () => {
    expect(stateOf(2, 0, 0, 100)).toBe('few_data');
    expect(stateOf(MIN_CHANCES - 1, 0, 0, 100)).toBe('few_data');
  });

  it('mastered needs enough chances, most of them taken and few losses', () => {
    expect(stateOf(15, 0, 0, 100)).toBe('mastered');
    expect(stateOf(15, 3, 5, 100)).toBe('mastered');
    expect(stateOf(15, 3, 10, 100)).toBe('learning');
    expect(stateOf(10, 6, 0, 100)).toBe('learning');
  });

  it('needs work when most chances go back', () => {
    expect(stateOf(6, 14, 0, 100)).toBe('needs_work');
    expect(stateOf(48, 97, 0, 770)).toBe('needs_work');
  });

  it('needs work when the idea decided a fifth of the losses, but not for a handful of them', () => {
    expect(stateOf(20, 0, 20, 100)).toBe('needs_work');
    expect(stateOf(0, 1, 3, 10)).toBe('few_data');
    // a few losses out of many (the real case: 38 forks in 770 losses) is not enough on its own
    expect(stateOf(60, 40, 38, 770)).toBe('learning');
  });
});

describe('the map', () => {
  it('counts taken, missed and suffered, apart for each concept', () => {
    const a = game({
      id: 'a',
      takenList: [{ ply: 2, motif: 'fork' }, { ply: 6, motif: 'fork' }, { ply: 8, gift: 'gift_loose' }],
      wastedList: [w({ motif: 'fork' }), w({ gift: 'gift_landed_free' }), w({ gift: 'gift_trade' })] as never,
    });
    const b = game({ id: 'b', result: 'loss', lossByOneMove: true, decisive: { ply: 9, number: '5.', san: 'Qh5', loss: 400, motif: 'pin', mistakeType: { key: 'tactic' } as never } });
    const c = game({ id: 'c', result: 'loss', lossByOneMove: true, decisive: { ply: 9, number: '5.', san: 'Qh5', loss: 400, mistakeType: { key: 'loose_piece' } as never } });
    const map = Object.fromEntries(conceptMap([a, b, c]).map((x) => [x.id, x]));
    expect([map['fork']!.taken, map['fork']!.missed, map['fork']!.suffered]).toEqual([2, 1, 0]);
    expect([map['pin']!.taken, map['pin']!.missed, map['pin']!.suffered]).toEqual([0, 0, 1]);
    // a free piece is both gifts (the one that just moved and the one left behind); a trade is not a free piece
    expect([map['loose_piece']!.taken, map['loose_piece']!.missed, map['loose_piece']!.suffered]).toEqual([1, 1, 1]);
    expect([...map['loose_piece']!.sufferedAt.keys()]).toEqual(['c']);
    expect([...map['fork']!.takenAt]).toEqual([['a', 2]]);
  });

  it('counts only losses by one move, and ignores a mate as a named reply', () => {
    const lost = game({ id: 'x', result: 'loss', lossByOneMove: false, decisive: { ply: 9, number: '5.', san: 'Qh5', loss: 400, motif: 'fork' } });
    expect(conceptMap([lost]).find((x) => x.id === 'fork')!.suffered).toBe(0);
  });

  it('works with records from before the taken list existed', () => {
    expect(conceptMap([game({})]).every((x) => x.taken === 0 && x.state === 'few_data')).toBe(true);
  });
});

describe('the minimum of chances', () => {
  it('is 15: below it the map does not judge, however good or bad the rate looks', () => {
    expect(MIN_CHANCES).toBe(15);
    expect(stateOf(5, 6, 0, 700)).toBe('few_data');
    expect(stateOf(14, 0, 0, 700)).toBe('few_data');
    expect(stateOf(1, 13, 0, 700)).toBe('few_data');
    expect(stateOf(7, 8, 0, 700)).toBe('needs_work');
  });
});
