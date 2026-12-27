import { describe, expect, it } from 'vitest';
import { createTranslator, DICTIONARIES, LANGUAGES, DEFAULT_LANGUAGE, msg } from '../src/core/i18n';

/** Names of the {gaps} of a text (functions are checked by running them, below). */
const gaps = (m: unknown): string[] =>
  typeof m === 'string' ? [...new Set([...m.matchAll(/\{(\w+)(?::\d)?\}/g)].map((x) => x[1] as string))].sort() : [];

describe('every language keeps the same {gaps} as English', () => {
  const base = DICTIONARIES[DEFAULT_LANGUAGE]!;
  for (const lang of LANGUAGES.filter((l) => l !== DEFAULT_LANGUAGE)) {
    it(lang, () => {
      const dic = DICTIONARIES[lang]!;
      const diff: string[] = [];
      for (const [k, v] of Object.entries(base)) {
        if (typeof v !== 'string' || typeof dic[k] !== 'string') continue; // sentences-as-functions are checked below
        const a = gaps(v);
        const b = gaps(dic[k]);
        if (a.join() !== b.join()) diff.push(`${k}: ${a.join()} ≠ ${b.join()}`);
      }
      expect(diff).toEqual([]);
    });
  }
});

describe('Spanish: sentences with gender and plural', () => {
  const t = createTranslator('es');
  it('agrees the piece', () => {
    expect(t('error.loose_piece', { piece: 'r', square: 'e4' })).toBe('la torre en e4 quedó sin defensa y podía ser capturada');
    expect(t('error.loose_piece', { piece: 'b', square: 'c4' })).toBe('el alfil en c4 quedó sin defensa y podía ser capturado');
    expect(t('ans.pieces', { p1: 'n', s1: 'f3', p2: 'q', s2: 'd1' })).toBe('el caballo en f3 y la dama en d1');
  });
  it('talks to you or about the opponent', () => {
    expect(t('report.missed_mate', { who: msg('report.you'), n: 3, move: '12Qh7' })).toContain('Dejaste escapar');
    expect(t('report.missed_mate', { who: 'Ana', n: 3, move: '12Qh7' })).toContain('Ana dejó escapar');
  });
  it('plural', () => {
    expect(t('ui.games.count', { count: 1 })).toBe('1 partida');
    expect(t('ui.games.count', { count: 0 })).toBe('0 partidas');
    expect(t('ui.games.count', { count: 5 })).toBe('5 partidas');
  });
});
