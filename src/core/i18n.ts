import { en } from './textos/en';
import { es } from './textos/es';
import { localizeMoves } from './notation';
import { pt } from './textos/pt';

/**
 * The program's languages. English is the default and the source of truth for the keys: Portuguese must have all of
 * them (the compiler warns if one is missing). To add a language (e.g. Spanish): create `textos/es.ts`, include it
 * here and in `IDIOMAS`; while a key is missing, the translator falls back to English.
 */
export type Language = 'en' | 'pt' | 'es';
export const LANGUAGES: readonly Language[] = ['en', 'pt', 'es'];
export const DEFAULT_LANGUAGE: Language = 'en';

/** "auto" follows the system language. */
export type LanguagePreference = Language | 'auto';

/** A parameter may be another text not yet translated (e.g. the name of a side, "white"/"white"). */
export type Param = string | number | Msg;
export type Params = Record<string, Param>;
/** Plain text with {parameters}, or a function (for sentences where gender/plural changes the whole sentence). */
export type Message = string | ((p: Params, t: LooseTranslator) => string);
/** The translator as seen from inside a function-sentence (a loose key, e.g. `piece.${code}`). */
export type LooseTranslator = (chave: string, params?: Params) => string;
export type Dictionary = Record<string, Message>;

/** The English keys; plural variants (`chave_one`, `chave_other`) count as the key without the suffix. */
type SemPlural<K> = K extends `${infer B}_one` | `${infer B}_other` | `${infer B}_few` | `${infer B}_many` ? B : K;
export type TextKey = SemPlural<keyof typeof en> & string;

export type Translator = (chave: TextKey, params?: Params) => string;

/** A text not yet translated: the core returns this and the UI calls `dizer`. It serializes well (JSON). */
export interface Msg {
  id: TextKey;
  params?: Params;
}

export const msg = (id: TextKey, params?: Params): Msg => (params ? { id, params } : { id });

export const DICTIONARIES: Partial<Record<Language, Dictionary>> = { en, pt, es };

/** pt-BR, pt-PT... → 'pt'; any language still without a translation → English. */
export function systemLanguage(locale: string | undefined): Language {
  const base = (locale ?? '').toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((i) => i === base) ?? DEFAULT_LANGUAGE;
}

export function resolveLanguage(preferencia: LanguagePreference | undefined, locale: string | undefined): Language {
  return preferencia && preferencia !== 'auto' ? preferencia : systemLanguage(locale);
}

const LOCAL: Record<Language, string> = { en: 'en-US', pt: 'pt-BR', es: 'es-ES' };

/**
 * Replaces {name} with the parameter. {name:2} formats a number with 2 decimal places in the language's style (7,9 in
 * Portuguese, 7.9 in English). A parameter that is another Texto is translated on the spot.
 */
function interpolate(modelo: string, p: Params, idioma: Language, t: Translator): string {
  return modelo.replace(/\{(\w+)(?::(\d))?\}/g, (_, nome: string, casas: string | undefined) => {
    const v = p[nome];
    if (v === undefined) return `{${nome}}`;
    if (typeof v === 'object') return t(v.id, v.params);
    if (typeof v === 'number' && casas !== undefined) {
      const n = Number(casas);
      return v.toLocaleString(LOCAL[idioma], { minimumFractionDigits: n, maximumFractionDigits: n });
    }
    return String(v);
  });
}

/** The parameters that carry moves (in the standard English letters): they are rewritten in the chosen notation. */
const MOVE_PARAMS = ['san', 'best', 'move', 'reply', 'list', 'arrow'];

function withNotation(params: Params, notacao: Language): Params {
  if (notacao === 'en') return params;
  const out: Params = { ...params };
  for (const nome of MOVE_PARAMS) {
    const v = out[nome];
    if (typeof v === 'string') out[nome] = localizeMoves(v, notacao);
  }
  return out;
}

/** `notacao`: the letters of the pieces in the moves (by default, the language's own). */
export function createTranslator(idioma: Language, fontes: Partial<Record<Language, Dictionary>> = DICTIONARIES, notacao: Language = idioma): Translator {
  const cldr = new Intl.PluralRules(idioma);
  // the official pt rule treats 0 as singular ("0 partida"); the program has always said "0 partidas", which sounds
  // more natural
  const regra = { select: (n: number) => (idioma === 'pt' ? (n === 1 ? 'one' : 'other') : cldr.select(n)) };
  const procurar = (chave: string, params?: Params): Message | undefined => {
    for (const dic of [fontes[idioma], fontes[DEFAULT_LANGUAGE]]) {
      if (!dic) continue;
      if (typeof params?.['count'] === 'number') {
        const plural = dic[`${chave}_${regra.select(params['count'])}`] ?? dic[`${chave}_other`];
        if (plural !== undefined) return plural;
      }
      if (dic[chave] !== undefined) return dic[chave];
    }
    return undefined;
  };
  const t: Translator = (chave, entrada = {}) => {
    const params = withNotation(entrada, notacao);
    const m = procurar(chave, params);
    if (m === undefined) return chave; // key without a translation: shows the key itself (visible in the tests)
    return typeof m === 'function' ? m(params, t as LooseTranslator) : interpolate(m, params, idioma, t);
  };
  return t;
}

export const say = (t: Translator, x: Msg): string => t(x.id, x.params);

/** Formats a number in the language's style (the UI uses it for values that do not go through a sentence). */
export const num = (idioma: Language, n: number, casas = 0): string =>
  n.toLocaleString(LOCAL[idioma], { minimumFractionDigits: casas, maximumFractionDigits: casas });

/* ---------- errors the UI translates ---------- */

const ERROR_MARK = '\u0001i18n:';

/**
 * An Error whose message carries a sentence still without a language. Electron only hands the error's message to the
 * UI (and several failures become text in results), so the sentence travels inside the message itself and
 * `mensagemDoErro` translates it.
 */
export function translatableError(id: TextKey, params?: Params): Error {
  return new Error(`${ERROR_MARK}${JSON.stringify(msg(id, params))}`);
}

/**
 * Translates an error message that may (or may not) carry a sentence without a language; the rest stays as it came.
 */
export function translateMessage(t: Translator, mensagem: string): string {
  const limpa = mensagem.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const i = limpa.indexOf(ERROR_MARK);
  if (i < 0) return limpa;
  try {
    return say(t, JSON.parse(limpa.slice(i + ERROR_MARK.length)) as Msg);
  } catch {
    return limpa;
  }
}

export const errorMessage = (t: Translator, e: unknown): string => translateMessage(t, e instanceof Error ? e.message : String(e));