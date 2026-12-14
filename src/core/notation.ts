import type { Language } from './i18n';

/**
 * The letters of the pieces in the moves, by language. The program always stores and exports moves in the standard
 * English letters (K Q R B N); these letters only change what is SHOWN on screen.
 */
export type NotationPreference = Language | 'auto';

type Letters = Record<'K' | 'Q' | 'R' | 'B' | 'N', string>;
export const PIECE_LETTERS: Record<Language, Letters> = {
  en: { K: 'K', Q: 'Q', R: 'R', B: 'B', N: 'N' },
  pt: { K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' }, // rei, dama, torre, bispo, cavalo
  es: { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' }, // rey, dama, torre, alfil, caballo
};

/** A piece letter that begins a move (Nf3, Qxd5, Rae1, N1c3) or a promotion (=Q); never inside a word. */
const MOVE_LETTER = /(?<![A-Za-z])([KQRBN])(?=[a-h]?[1-8]?x?[a-h][1-8])|(?<==)([QRBN])(?![A-Za-z])/g;

/** Rewrites the piece letters of the moves inside a text that came from the program (English letters in). */
export function localizeMoves(texto: string, idioma: Language): string {
  if (idioma === 'en') return texto;
  const letras = PIECE_LETTERS[idioma];
  return texto.replace(MOVE_LETTER, (_, a: keyof Letters | undefined, b: keyof Letters | undefined) => letras[(a ?? b) as keyof Letters]);
}

export const resolveNotation = (preferencia: NotationPreference | undefined, idioma: Language): Language =>
  preferencia && preferencia !== 'auto' ? preferencia : idioma;
