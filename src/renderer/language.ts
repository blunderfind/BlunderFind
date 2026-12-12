import { createTranslator, say as sayWith, errorMessage, resolveLanguage, translateMessage, type TextKey, type Language, type Params, type LanguagePreference, type Msg } from '../core/i18n';

let currentLanguage: Language = 'en';
let translate = createTranslator(currentLanguage);
let firstTime = true;
const listeners: Array<() => void> = [];

/** Translates a key into the chosen language. */
export const t = (chave: TextKey, params?: Params): string => translate(chave, params);

/** Translates a structured text coming from the core (e.g. the reason for a mistake). */
export const say = (x: Msg): string => sayWith(translate, x);

/** The message of an error (or of a reason text coming from the core) in the screen's language. */
export const message = (e: unknown): string => errorMessage(translate, e);
export const translateText = (texto: string): string => translateMessage(translate, texto);

export const chosenLanguage = (): Language => currentLanguage;

/**
 * Registers something that has to be redrawn when the language changes (labels built by the code, not by the HTML).
 */
export function onLanguageChange(fn: () => void): void {
  listeners.push(fn);
}

const keyOf = (el: Element, atributo: string): TextKey | undefined => (el.getAttribute(atributo) as TextKey | null) ?? undefined;

/**
 * Swaps the fixed texts of the HTML. Attributes: data-i18n (text), data-i18n-html (text with <b>), data-i18n-title /
 * -placeholder / -aria-label, data-i18n-cap (capitalized first letter) and data-i18n-init (only the first time: the
 * code changes this text later, and a language change must not erase what is happening on screen).
 */
export function translatePage(raiz: ParentNode, inicial: boolean): void {
  for (const el of raiz.querySelectorAll('[data-i18n]')) {
    const text = translate(keyOf(el, 'data-i18n')!);
    el.textContent = el.hasAttribute('data-i18n-cap') ? text.charAt(0).toUpperCase() + text.slice(1) : text;
  }
  for (const el of raiz.querySelectorAll('[data-i18n-html]')) el.innerHTML = translate(keyOf(el, 'data-i18n-html')!);
  if (inicial) {
    for (const el of raiz.querySelectorAll('[data-i18n-init]')) el.textContent = translate(keyOf(el, 'data-i18n-init')!);
  }
  for (const atributo of ['title', 'placeholder', 'aria-label']) {
    for (const el of raiz.querySelectorAll(`[data-i18n-${atributo}]`)) el.setAttribute(atributo, translate(keyOf(el, `data-i18n-${atributo}`)!));
  }
}

/** Applies the preference (or the system language, if "auto"). Returns true if the language changed. */
export function setLanguage(preferencia: LanguagePreference): boolean {
  const novo = resolveLanguage(preferencia, navigator.language);
  const mudou = novo !== currentLanguage;
  currentLanguage = novo;
  translate = createTranslator(novo);
  document.documentElement.lang = novo === 'pt' ? 'pt-BR' : 'en';
  translatePage(document, firstTime);
  firstTime = false;
  if (mudou) for (const fn of listeners) fn();
  return mudou;
}
