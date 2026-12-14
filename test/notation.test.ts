import { describe, expect, it } from 'vitest';
import { createTranslator } from '../src/core/i18n';
import { localizeMoves, resolveNotation } from '../src/core/notation';
import { normalize as normalizeConfig, DEFAULT_CONFIG } from '../src/core/config';

describe('the piece letters of the moves', () => {
  it('English stays as it is', () => {
    expect(localizeMoves('Nf3 Qxd5+ e8=Q O-O', 'en')).toBe('Nf3 Qxd5+ e8=Q O-O');
  });
  it('Portuguese: rei, dama, torre, bispo, cavalo', () => {
    expect(localizeMoves('Nf3, Bc4, Qxd5+, Rae1, Kf1', 'pt')).toBe('Cf3, Bc4, Dxd5+, Tae1, Rf1');
    expect(localizeMoves('12.e8=Q', 'pt')).toBe('12.e8=D');
  });
  it('Spanish: rey, dama, torre, alfil, caballo', () => {
    expect(localizeMoves('12Qh7 13...Bb4 Nbd2 N1c3 axb8=N#', 'es')).toBe('12Dh7 13...Ab4 Cbd2 C1c3 axb8=C#');
  });
  it('does not touch castling, pawns, words or names', () => {
    expect(localizeMoves('O-O-O e4 exd5 Bob Ready Rd', 'es')).toBe('O-O-O e4 exd5 Bob Ready Rd');
    expect(localizeMoves('the Knight on Nf3', 'pt')).toBe('the Knight on Cf3');
  });
  it('follows the interface unless a language is chosen', () => {
    expect(resolveNotation('auto', 'es')).toBe('es');
    expect(resolveNotation(undefined, 'pt')).toBe('pt');
    expect(resolveNotation('en', 'es')).toBe('en');
  });
});

describe('the translator uses the chosen notation', () => {
  it('Spanish interface, Spanish letters by default', () => {
    expect(createTranslator('es')('ans.best_check', { best: 'Qh7' })).toBe('Dh7 da jaque.');
  });
  it('Spanish interface, English letters when chosen (the book is in English)', () => {
    expect(createTranslator('es', undefined, 'en')('ans.best_check', { best: 'Qh7' })).toBe('Qh7 da jaque.');
  });
  it('leaves names and other parameters alone', () => {
    const t = createTranslator('pt');
    expect(t('report.played.win', { side: 'x', opp: 'Rd4Fan', term: '' })).toContain('Rd4Fan');
  });
});

describe('the notation preference is stored safely', () => {
  it('defaults to auto and ignores junk', () => {
    expect(DEFAULT_CONFIG.notation).toBe('auto');
    expect(normalizeConfig({ notation: 'es' }).notation).toBe('es');
    expect(normalizeConfig({ notation: 'xx<script>' as never }).notation).toBe('auto');
  });
});
