import { describe, expect, it } from 'vitest';
import { findTerms, glossaryEntries, GLOSSARY_IDS, type GlossaryEntry } from '../src/core/glossary';
import { createTranslator, say, msg, type TextKey, type Language } from '../src/core/i18n';

const entradas: GlossaryEntry[] = [
  { id: 'loose', terms: ['undefended'] },
  { id: 'cp', terms: ['cp'] },
  { id: 'accuracy', terms: ['estimated accuracy', 'accuracy'] },
];
const ids = (x: ReturnType<typeof findTerms>): string[] => x.map((a) => a.id);

describe('acharTermos', () => {
  it('acha o termo sem diferenciar maiúsculas e devolve onde ele termina', () => {
    const a = findTerms('A piece left Undefended here', entradas);
    expect(a).toEqual([{ id: 'loose', start: 13, end: 23 }]);
  });

  it('só palavras inteiras: "cp" não vale dentro de outra palavra', () => {
    expect(findTerms('excpt cpu cp1', entradas)).toEqual([]);
    expect(ids(findTerms('perdeu 88 cp por lance', entradas))).toEqual(['cp']);
    expect(ids(findTerms('(88 cp)', entradas))).toEqual(['cp']);
  });

  it('cada entrada aparece uma vez só, na primeira ocorrência', () => {
    const a = findTerms('88 cp, depois 90 cp', entradas);
    expect(a).toEqual([{ id: 'cp', start: 3, end: 5 }]);
  });

  it('ignora as entradas que já estão na área', () => {
    expect(findTerms('88 cp e undefended', entradas, new Set(['cp']))).toEqual([{ id: 'loose', start: 8, end: 18 }]);
  });

  it('o termo mais comprido vence quando começam no mesmo ponto ou um cobre o outro', () => {
    expect(findTerms('Estimated accuracy: 85%', entradas)).toEqual([{ id: 'accuracy', start: 0, end: 18 }]);
  });

  it('devolve na ordem do texto', () => {
    expect(ids(findTerms('undefended and 50 cp', entradas))).toEqual(['loose', 'cp']);
  });

  it('acentos contam como letras', () => {
    const pt: GlossaryEntry[] = [{ id: 'accuracy', terms: ['precisão'] }];
    expect(findTerms('a precisão média', pt)).toHaveLength(1);
    expect(findTerms('as imprecisões', pt)).toEqual([]);
  });
});

describe.each(['en', 'pt'] as Language[])('o glossário em %s', (idioma) => {
  const t = createTranslator(idioma);
  const todas = glossaryEntries(t);
  const doTexto = (x: ReturnType<typeof msg>): string[] => ids(findTerms(say(t, x), todas));

  it('toda entrada tem título, explicação, complemento e termos', () => {
    for (const id of GLOSSARY_IDS) {
      expect(t(`gloss.${id}.title` as TextKey).trim().length).toBeGreaterThan(3);
      for (const parte of ['text', 'more']) expect(t(`gloss.${id}.${parte}` as TextKey).trim().length).toBeGreaterThan(10);
    }
    for (const e of todas) expect(e.terms.length).toBeGreaterThan(0);
  });

  it('as causas do BASE ganham a explicação certa', () => {
    expect(doTexto(msg('finding.cause.loose'))).toEqual(['loose']);
    expect(doTexto(msg('finding.cause.tactic'))).toEqual(['tactic']);
    expect(doTexto(msg('finding.cause.mate'))).toEqual(['mate']);
    expect(doTexto(msg('finding.cause.positional'))).toEqual(['positional']);
  });

  it('os motivos do erro no lance também', () => {
    expect(doTexto(msg('error.loose_piece', { piece: 'n', square: 'e5' }))).toEqual(['loose']);
    expect(doTexto(msg('error.positional'))).toEqual(['positional']);
    expect(doTexto(msg('error.mate', { n: 2 }))).toEqual(['mate']);
  });
});
