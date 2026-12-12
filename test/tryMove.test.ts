import { describe, expect, it } from 'vitest';
import { judgeTry, solved } from '../src/core/tryMove';
import type { MoveDetail } from '../src/core/gameDetail';

// the analysis keeps scores from White's side; only the distance to the best matters here
const move = {
  uci: 'a1a2',
  alternatives: [
    { uci: 'e2e4', san: 'e4', cp: 200 },
    { uci: 'd2d4', san: 'd4', cp: 170 },
    { uci: 'g1f3', san: 'Nf3', cp: 20 },
  ],
} as unknown as MoveDetail;

describe('what would you play now', () => {
  it('tells the best, an almost as good one, the game move and the rest apart', () => {
    expect(judgeTry(move, 'e2e4')).toBe('try.best');
    expect(judgeTry(move, 'd2d4')).toBe('try.good');
    expect(judgeTry(move, 'g1f3')).toBe('try.no');
    expect(judgeTry(move, 'a1a2')).toBe('try.game');
    expect(judgeTry(move, 'h2h4')).toBe('try.no');
    expect(solved('try.good')).toBe(true);
    expect(solved('try.game')).toBe(false);
  });

  it('does not call the game move wrong when it was no mistake', () => {
    expect(judgeTry({ ...move, loss: 10 }, 'a1a2')).toBe('try.game_ok');
    expect(judgeTry({ ...move, loss: 300 }, 'a1a2')).toBe('try.game');
    expect(solved('try.game_ok')).toBe(true);
  });

  it('accepts another mate when the best is a mate', () => {
    const mates = { uci: 'a1a2', alternatives: [{ uci: 'h5f7', san: 'Qxf7#', mate: 1 }, { uci: 'c4f7', san: 'Bxf7+', mate: 3 }] } as unknown as MoveDetail;
    expect(judgeTry(mates, 'c4f7')).toBe('try.good');
  });
});
