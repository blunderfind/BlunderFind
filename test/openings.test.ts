import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { openingAt } from '../src/core/openings';

const play = (line: string): { fen: string }[] => {
  const chess = new Chess();
  return line.split(' ').map((san) => ({ fen: chess.move(san).after }));
};

describe('opening detection', () => {
  it('follows the moves and keeps the last name once the game leaves the known lines', () => {
    const moves = play('e4 c5 Nf3 d6 a3 h6 Ra2 Rh7 Ra1 Rh8');
    expect(openingAt(moves, 0)).toBeUndefined();
    expect(openingAt(moves, 2)?.name).toBe('Sicilian Defense');
    expect(openingAt(moves, 2)?.eco).toBe('B20');
    expect(openingAt(moves, moves.length)?.name).toMatch(/^Sicilian Defense/);
  });

  it('recognizes the same position reached by another move order', () => {
    expect(openingAt(play('d4 d5 c4 e6'), 4)).toEqual(openingAt(play('c4 e6 d4 d5'), 4));
  });
});
