import { msg, type Msg, type TextKey } from './i18n';

/**
 * The app's texts speak to "you". When the game has no player that is me, there is no "you": these texts have a
 * second version (key + `_n`) that names the side that moved, "White" / "Black".
 */
const NEUTRAL = new Set<string>([
  'ask.should',
  'state.change',
  'state.keep',
  'ans.cost_blunder',
  'ans.cost_inaccuracy',
  'ans.cost_mistake',
  'ans.cost_to_mate',
  'ans.cost_missed_mate',
  'ans.should',
  'ans.reply_after',
  'ans.best_vs',
  'ans.rank_2',
  'ans.rank_3',
  'ans.rank_out',
  'ans.why_not_mate',
  'ans.why_not_mate_nobest',
  'ans.threat_attacks',
  'ans.threat_trapped',
  'ans.reply_traps',
]);

/** The same phrase without "you", for a game where nobody is me. `side` is who made the move the phrase is about. */
export function withoutYou(m: Msg, side: 'white' | 'black'): Msg {
  if (!NEUTRAL.has(m.id)) return m;
  return msg(`${m.id}_n` as TextKey, { ...m.params, who: msg(side === 'white' ? 'who.white' : 'who.black') });
}
