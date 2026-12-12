import type { ProfileGame } from './profile';
import { gaps, type GapKind } from './strengths';

/**
 * "Do this next": one single thing to work on, for who opens the program tired. There is one on each side and the player
 * picks: red (stop losing by a single move) or green (win the games where the advantage was big). In both, it is the most
 * common kind of mistake, with a few of those games to look at each day.
 */
export type Side = 'red' | 'green';

export interface NextStep {
  kind: Exclude<GapKind, 'none'>;
  /** share (%) of the games of that side that went with this kind of mistake */
  share: number;
  /** the games to practise with, the newest first; `ply` is the heaviest mistake of each */
  games: { id: string; ply: number; opponent: string; date: string }[];
}

const KINDS = ['loose_piece', 'tactic', 'mate', 'positional'] as const;
const kindOfGame = (p: ProfileGame): NextStep['kind'] => p.decisive!.mistakeType?.key ?? 'positional';

export function nextStep(all: ProfileGame[], side: Side): NextStep | undefined {
  let kind: NextStep['kind'];
  let share: number;
  let these: ProfileGame[];
  if (side === 'green') {
    const gap = gaps(all).find((g) => g.id === 'converted');
    const top = gap?.kinds.find((k) => k.kind !== 'none');
    if (!gap || !top || top.kind === 'none') return undefined;
    const ids = new Set(top.ids);
    kind = top.kind;
    share = Math.round((top.count / gap.total) * 100);
    these = all.filter((p) => ids.has(p.id) && p.decisive);
  } else {
    const lost = all.filter((p) => p.lossByOneMove && p.decisive);
    const byKind = KINDS.map((k) => ({ k, games: lost.filter((p) => kindOfGame(p) === k) })).sort((a, b) => b.games.length - a.games.length);
    const top = byKind[0]!;
    if (top.games.length === 0) return undefined;
    kind = top.k;
    share = Math.round((top.games.length / lost.length) * 100);
    these = top.games;
  }
  // the app's own analysis knows the best move, so the player can check the answer
  const analysed = these.filter((p) => p.source === 'analise');
  // for an advantage, best of all when the mistake came after the biggest one: it is the move that gave it away
  const after = side === 'green' ? analysed.filter((p) => p.decisive!.ply > (p.peakPly ?? 0)) : [];
  const games = (after.length > 0 ? after : analysed)
    .sort((a, b) => `${b.date} ${b.utcTime ?? ''}`.localeCompare(`${a.date} ${a.utcTime ?? ''}`))
    .map((p) => ({ id: p.id, ply: p.decisive!.ply, opponent: p.opponent, date: p.date }));
  if (games.length === 0) return undefined;
  return { kind, share, games };
}

/** What is kept between visits: today's games, which were opened, and the ones already looked at on other days. */
export interface Practice {
  date: string;
  ids: string[];
  opened: string[];
  seen: string[];
}

export const PER_DAY = 3;

/** Today's games: the same all day; on a new day, the next ones not looked at yet (starting over when they run out). */
export function todaysPractice(pool: string[], kept: Practice | undefined, today: string): Practice {
  const sameDay = kept?.date === today;
  let seen = sameDay ? kept.seen : [...new Set([...(kept?.seen ?? []), ...(kept?.opened ?? [])])];
  const inPool = new Set(pool);
  const ids = sameDay ? kept.ids.filter((id) => inPool.has(id)) : [];
  const fill = (): void => {
    for (const id of pool) if (ids.length < PER_DAY && !ids.includes(id) && !seen.includes(id)) ids.push(id);
  };
  fill();
  if (ids.length < Math.min(PER_DAY, pool.length)) {
    seen = [];
    fill();
  }
  return { date: today, ids, opened: sameDay ? kept.opened : [], seen };
}
