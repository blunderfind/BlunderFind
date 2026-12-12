import type { TextKey } from './i18n';

/**
 * The glossary: explains in plain words the terms the program uses in its findings and comments. Here is only what
 * does not depend on the UI: finding, in a text, where a term appears. The texts live in textos/{en,pt}.ts (keys
 * gloss.<id>.title / .text / .more / .terms; each language's terms are separated by "|").
 */
export const GLOSSARY_IDS = ['loose', 'tactic', 'mate', 'positional', 'cp', 'accuracy'] as const;
export type GlossaryId = (typeof GLOSSARY_IDS)[number];

export interface GlossaryEntry {
  id: GlossaryId;
  terms: string[];
}

export interface FindingTerm {
  id: GlossaryId;
  /** position in the text (inicio included, fim excluded) */
  start: number;
  end: number;
}

/** The terms of each entry, in the language of the translator received. */
export const glossaryEntries = (traduzir: (chave: TextKey) => string): GlossaryEntry[] =>
  GLOSSARY_IDS.map((id) => ({
    id,
    terms: traduzir(`gloss.${id}.terms` as TextKey)
      .split('|')
      .map((x) => x.trim())
      .filter(Boolean),
  }));

const isLetter = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/**
 * Where each term first appears in the text (case-insensitive, whole words only). Each entry appears at most once,
 * those already in `ja` are ignored and two terms never overlap. Returns them in text order.
 */
export function findTerms(texto: string, entradas: readonly GlossaryEntry[], ja: ReadonlySet<GlossaryId> = new Set()): FindingTerm[] {
  const minusculo = texto.toLowerCase();
  const candidatos: FindingTerm[] = [];
  for (const entrada of entradas) {
    if (ja.has(entrada.id)) continue;
    let melhor: FindingTerm | undefined;
    for (const termo of entrada.terms) {
      const alvo = termo.toLowerCase();
      for (let i = minusculo.indexOf(alvo); i >= 0; i = minusculo.indexOf(alvo, i + 1)) {
        const fim = i + alvo.length;
        if (isLetter(minusculo[i - 1]) || isLetter(minusculo[fim])) continue;
        // the term that appears first wins; at the same point, the longest
        if (!melhor || i < melhor.start || (i === melhor.start && fim > melhor.end)) melhor = { id: entrada.id, start: i, end: fim };
        break;
      }
    }
    if (melhor) candidatos.push(melhor);
  }
  candidatos.sort((a, b) => a.start - b.start || b.end - a.end);
  const achados: FindingTerm[] = [];
  let ate = 0;
  for (const c of candidatos) {
    if (c.start < ate) continue;
    achados.push(c);
    ate = c.end;
  }
  return achados;
}
