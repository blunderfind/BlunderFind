import type { ErrorKey } from './mistakes';
import { MISTAKE_ORDER, MISTAKE_LABEL, type ProfileGame } from './profile';
import { msg, type Msg } from './i18n';

/** How many examples the report shows per kind of mistake. */
export const EXAMPLES_PER_CAUSE = 3;

export interface CauseExamples {
  key: ErrorKey;
  label: Msg;
  /** how many single-mistake losses have this cause (under the current filters) */
  total: number;
  /** the heaviest games of this cause, the biggest loss first */
  examples: ProfileGame[];
}

/**
 * For the report: for each kind of mistake (undefended piece, allowed tactic, mate, positional), the games in which
 * the decisive mistake cost the most. Only games analyzed by the app itself are used, because only they bring the
 * best move and the position to draw; a tie in the loss is broken by the newest game.
 */
export function examplesPerCause(partidas: ProfileGame[], porCausa = EXAMPLES_PER_CAUSE): CauseExamples[] {
  const erros = partidas.filter((p) => p.lossByOneMove && p.decisive?.mistakeType);
  return MISTAKE_ORDER.flatMap((key) => {
    const dessa = erros.filter((p) => p.decisive!.mistakeType!.key === key);
    if (dessa.length === 0) return [];
    const examples = dessa
      .filter((p) => p.source === 'analise')
      .sort((a, b) => b.decisive!.loss - a.decisive!.loss || b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
      .slice(0, Math.max(0, porCausa));
    return [{ key: key, label: msg(MISTAKE_LABEL[key]), total: dessa.length, examples: examples }];
  });
}
