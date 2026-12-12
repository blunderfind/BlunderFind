import { createTranslator, errorMessage, type Language } from '../src/core/i18n';

/**
 * The message of the error the function throws, in the requested language (the core throws sentences without a
 * language).
 */
export function mensagemEm(fn: () => unknown, idioma: Language = 'pt'): string {
  try {
    fn();
  } catch (e) {
    return errorMessage(createTranslator(idioma), e);
  }
  return '';
}
