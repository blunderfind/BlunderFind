import { describe, expect, it } from 'vitest';
import { moveIdeas } from '../src/core/moveIdeas';
import { createTranslator, msg, say } from '../src/core/i18n';

const names = (list: { piece: string; square: string }[]) => list.map((p) => p.piece + p.square);

describe('what a move does', () => {
  it('names the fork and does not repeat its pieces as threats', () => {
    const r = moveIdeas('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7')!;
    expect(r.motif?.motif).toBe('fork');
    expect(names(r.motifPieces)).toContain('ra8');
    expect(r.threatens).toEqual([]);
  });

  it('takes the moved piece out of danger', () => {
    const r = moveIdeas('4k3/8/8/4p3/3Q4/8/8/4K3 w - - 0 1', 'd4d1')!;
    expect(r.rescues).toEqual({ piece: 'q', square: 'd4' });
  });

  it('defends a piece the opponent could win', () => {
    const r = moveIdeas('4k3/8/8/8/8/r4N2/8/4K2R w - - 0 1', 'h1h3')!;
    expect(names(r.saves)).toEqual(['nf3']);
  });

  it('protects an undefended piece nobody is attacking yet', () => {
    const r = moveIdeas('4k3/8/8/8/8/8/3Q4/R5K1 w - - 0 1', 'd2b2')!;
    expect(names(r.protects)).toEqual(['ra1']);
    expect(r.saves).toEqual([]);
  });

  it('says what it starts to threaten', () => {
    // a defended pawn move that hits the queen (without f7 the pawn is just taken, and that is no threat)
    const r = moveIdeas('4k3/5pp1/8/7Q/8/8/8/4K3 b - - 0 1', 'g7g6')!;
    expect(names(r.threatens)).toEqual(['qh5']);
  });

  it('invents nothing for a quiet move, and does not count a threat made by a piece given away', () => {
    const quiet = moveIdeas('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e3')!;
    expect([quiet.motif, quiet.rescues, quiet.threatens.length, quiet.saves.length, quiet.protects.length]).toEqual([undefined, undefined, 0, 0, 0]);
    // the knight attacks the queen but is simply taken by the pawn
    const given = moveIdeas('4k3/8/2p5/8/5q2/8/2N5/4K3 w - - 0 1', 'c2d4')!;
    expect(given.threatens).toEqual([]);
  });

  it('is not fooled by an illegal move', () => {
    expect(moveIdeas('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'a1a8')).toBeUndefined();
  });
});

describe('the sentences', () => {
  it('lists the pieces in the language of the player', () => {
    const list = msg('ans.pieces', { p1: 'q', s1: 'h5', p2: 'r', s2: 'a8' });
    expect(say(createTranslator('pt'), msg('ans.idea_threatens', { best: 'g6', list }))).toBe('g6 passa a ameaçar a dama em h5 e a torre em a8.');
    expect(say(createTranslator('en'), msg('ans.idea_threatens', { best: 'g6', list }))).toBe('g6 starts to threaten the queen on h5 and the rook on a8.');
  });
});
