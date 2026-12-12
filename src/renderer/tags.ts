import { BASE_TAGS } from '../core/defaultTags';
import type { TextKey } from '../core/i18n';
import { t } from './language';

/**
 * The label's name in the screen's language. The 9 default ones have a translation; the ones the user created appear
 * as written.
 */
export function tagName(nome: string): string {
  const base = BASE_TAGS.find((e) => e.name === nome);
  return base ? t(`tag.${base.key}` as TextKey) : nome;
}

/**
 * The translated description, only when the stored one is the default (a description the user wrote is not replaced).
 */
export function tagDescription(e: { name: string; description: string }): string {
  const base = BASE_TAGS.find((x) => x.name === e.name);
  return base && e.description === base.description ? t(`tag.${base.key}.desc` as TextKey) : e.description;
}