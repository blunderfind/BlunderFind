/** The chess of the calculations (on chessops) must answer exactly what chess.js answers. */
import { describe, expect, it } from 'vitest';
import { Chess as Old } from 'chess.js';
import { Chess, type Square } from '../src/core/chess';

/** A repeatable draw, so a failure can be seen again. */
function draw(seed: number): () => number {
  let x = seed;
  return () => (x = (x * 48271) % 2147483647) / 2147483647;
}

const SQUARES = [...'abcdefgh'].flatMap((f) => [...'12345678'].map((r) => `${f}${r}` as Square));
const move = (m: { from: string; to: string; san: string; piece: string; color: string; captured?: string; promotion?: string }) =>
  [m.color, m.from, m.to, m.piece, m.captured ?? '-', m.promotion ?? '-', m.san].join(' ');

function same(old: Old, now: Chess): void {
  const at = old.fen();
  expect(now.fen()).toBe(at);
  expect(now.moves({ verbose: true }).map(move).sort(), at).toEqual(old.moves({ verbose: true }).map(move).sort());
  expect(now.board(), at).toEqual(old.board());
  expect([now.turn(), now.isCheck(), now.isCheckmate(), now.isStalemate(), now.isGameOver()], at).toEqual(
    [old.turn(), old.isCheck(), old.isCheckmate(), old.isStalemate(), old.isGameOver()],
  );
  for (const sq of SQUARES) {
    expect(now.get(sq), `${at} ${sq}`).toEqual(old.get(sq));
    for (const by of ['w', 'b'] as const) expect(now.attackers(sq, by), `${at} ${sq} ${by}`).toEqual(old.attackers(sq, by));
  }
}

describe('chess on chessops against chess.js', () => {
  it('answers the same along many random games', () => {
    const next = draw(20261227);
    for (let game = 0; game < 25; game++) {
      const old = new Old();
      const now = new Chess();
      for (let ply = 0; ply < 160 && !old.isGameOver(); ply++) {
        const list = old.moves({ verbose: true });
        const chosen = list[Math.floor(next() * list.length)]!;
        const byText = next() < 0.5;
        const input = byText ? chosen.san : { from: chosen.from, to: chosen.to, promotion: chosen.promotion };
        expect(move(now.move(input))).toBe(move(old.move(input)));
        if (ply % 9 === 0) same(old, now);
      }
      same(old, now);
    }
  }, 60_000);

  it('refuses what chess.js refuses', () => {
    for (const input of ['e5', { from: 'e2', to: 'e5' }, { from: 'e7', to: 'e5' }]) expect(() => new Chess().move(input)).toThrow();
  });

  it('takes a move back and takes a piece off the board', () => {
    const now = new Chess();
    const start = now.fen();
    now.move('e4');
    now.undo();
    expect(now.fen()).toBe(start);
    const old = new Old();
    old.remove('e1');
    now.remove('e1');
    expect(now.attackers('d1', 'w')).toEqual(old.attackers('d1', 'w'));
  });
});
