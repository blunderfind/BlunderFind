/**
 * Preferences the UI keeps in the browser itself (localStorage) and that also travel in the "change computer" backup.
 * It is kept separate because the UI and the main process use this list, and the UI cannot import Node.
 */
export const SCREEN_PREF_KEYS = ['tema', 'tabuleiro', 'escalaTabuleiro', 'setasErro', 'msPorPosicao'] as const;

export type ScreenPrefs = Record<string, string>;

/** Keeps only the known keys, with short text values (a backup comes from outside and is not trusted). */
export function clearScreenPrefs(entrada: unknown): ScreenPrefs {
  const saida: ScreenPrefs = {};
  if (!entrada || typeof entrada !== 'object') return saida;
  const o = entrada as Record<string, unknown>;
  for (const chave of SCREEN_PREF_KEYS) {
    const v = o[chave];
    if (typeof v === 'string' && v.length <= 32) saida[chave] = v;
  }
  return saida;
}
