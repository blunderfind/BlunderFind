import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTranslator, LANGUAGES, type TextKey } from '../src/core/i18n';

const html = readFileSync(join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
const ATRIBUTO = /data-i18n(?:-html|-init|-title|-placeholder|-aria-label)?="([^"]+)"/g;
const chaves = [...new Set([...html.matchAll(ATRIBUTO)].map((m) => m[1]!))];

describe('textos fixos do index.html', () => {
  it('usa chaves (não é um arquivo sem tradução)', () => {
    expect(chaves.length).toBeGreaterThan(100);
  });

  it.each(LANGUAGES)('toda chave usada na tela existe em %s', (idioma) => {
    const t = createTranslator(idioma);
    const faltando = chaves.filter((c) => t(c as TextKey) === c);
    expect(faltando).toEqual([]);
  });

  it('as frases com HTML só trazem <b>', () => {
    const chavesHtml = [...html.matchAll(/data-i18n-html="([^"]+)"/g)].map((m) => m[1]!);
    expect(chavesHtml.length).toBeGreaterThan(0);
    for (const idioma of LANGUAGES) {
      const t = createTranslator(idioma);
      for (const c of chavesHtml) {
        const tags = [...t(c as TextKey).matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => m[1]!.toLowerCase());
        expect(tags.every((tag) => tag === 'b'), `${idioma}:${c}`).toBe(true);
      }
    }
  });

  it('o português traduziu de fato (não repetiu o inglês) nos textos principais', () => {
    const en = createTranslator('en');
    const pt = createTranslator('pt');
    for (const c of ['ui.games.import', 'ui.play.start', 'ui.settings.title', 'ui.charts.loading']) {
      expect(pt(c as TextKey)).not.toBe(en(c as TextKey));
    }
  });
});
