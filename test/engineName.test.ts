import { describe, expect, it } from 'vitest';
import { looksLikeEngine } from '../src/core/engineName';

describe('nome de engine', () => {
  it('reconhece engines conhecidas, com versão', () => {
    expect(looksLikeEngine('Stockfish 260318')).toBe(true);
    expect(looksLikeEngine('Houdini 6.03')).toBe(true);
    expect(looksLikeEngine('Kaissa')).toBe(true);
    expect(looksLikeEngine('Maia-1600')).toBe(true);
  });

  it('não confunde pessoas com engines', () => {
    expect(looksLikeEngine('Manoale62')).toBe(false);
    expect(looksLikeEngine('Fischer, Robert')).toBe(false);
    expect(looksLikeEngine('Stockfishlover')).toBe(false);
  });
});
