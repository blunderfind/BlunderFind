import { describe, expect, it } from 'vitest';
import { Library } from '../src/core/library';

const PGN = '[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 *';

describe("the user's choice of studies", () => {
  it('imports as a study, whatever the filters', async () => {
    const lib = new Library();
    const r = await lib.importTextAsync(PGN, { minMoves: 20, asStudy: true });
    expect(r.added).toBe(1);
    expect(lib.list()[0]!.study).toBe(true);
  });

  it('moves a game to the studies and back, keeping the id', () => {
    const lib = new Library();
    lib.importText(PGN);
    const { id } = lib.list()[0]!;
    lib.setStudy(id, true);
    expect(lib.list()[0]).toMatchObject({ id, study: true });
    lib.setStudy(id, false);
    expect(lib.list()[0]!.id).toBe(id);
    expect(lib.list()[0]!.study).toBeUndefined();
  });
});
