import { describe, expect, it } from 'vitest';
import { AnnotationStore, hasContent, mergeAnnotation, normalizeAnnotation } from '../src/core/annotations';

describe("the user's own variations", () => {
  const v = { ply: 44, moves: ['f3d4', 'e5f3', 'd4f3'], text: 'the knight takes the invader' };

  it('keeps a good one and drops what is not a variation', () => {
    const a = normalizeAnnotation({ variations: [v, { ply: -1, moves: ['e2e4'] }, { ply: 0, moves: [] }, { ply: 0, moves: ['<b>'] }] });
    expect(a.variations).toEqual([v]);
    expect(hasContent(a)).toBe(true);
    expect(normalizeAnnotation({}).variations).toBeUndefined();
  });

  it('merging an import does not repeat or lose one', () => {
    const other = { ply: 2, moves: ['g1f3'], text: '' };
    const merged = mergeAnnotation(normalizeAnnotation({ variations: [v] }), normalizeAnnotation({ variations: [v, other] }));
    expect(merged.variations).toEqual([v, other]);
  });
});

it('keeps an explanation written before any move', () => {
  const store = new AnnotationStore();
  const only = { ply: 4, moves: [], text: 'what do I capture?' };
  expect(store.save('g', { variations: [only] }).variations).toEqual([only]);
  expect(store.save('g', { variations: [{ ply: 4, moves: [], text: '  ' }] }).variations).toBeUndefined();
});
