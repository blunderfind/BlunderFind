import type { ProfileGame } from './profile';

/**
 * The rating the site recorded for the user at the start of each game (PGN header), separated by site and by pace:
 * each one is its own scale, and mixing them would give a number that means nothing. It is not an estimate at all: it
 * is what is in the games.
 */

export type Pace = 'bullet' | 'blitz' | 'rapid' | 'classical';

/** Minimum number of games with a rating to show a pace (below that the number is just a point). */
export const MIN_RATING = 20;
/** The "in the last N games" of the change. */
export const WINDOW_VARIATION = 30;

/** Lichess's pace for a "base+increment" time control in seconds: estimated time = base + 40 × increment. */
export function paceOfControl(controle: string | undefined): Pace | undefined {
  const m = /^(\d+)(?:\+(\d+))?$/.exec((controle ?? '').trim());
  if (!m) return undefined;
  const estimado = Number(m[1]) + 40 * Number(m[2] ?? 0);
  if (estimado < 30) return undefined; // ultrabullet: few games, not worth a gauge
  return estimado < 180 ? 'bullet' : estimado < 480 ? 'blitz' : estimado < 1500 ? 'rapid' : 'classical';
}

export interface PaceRating {
  origin: string;
  pace: Pace;
  /** the rating at the start of the last recorded game */
  current: number;
  currentDate: string;
  /**
   * the rating at the start of the game N games ago (the change is current − this); absent when there are few games
   */
  antes?: number;
  games: number;
}

/** The ratings by site and pace (only those with enough games), from the most played pace to the least played. */
export function ratingsByPace(partidas: ProfileGame[]): PaceRating[] {
  const grupos = new Map<string, { origin: string; pace: Pace; items: { when: string; elo: number }[] }>();
  for (const p of partidas) {
    const ritmo = paceOfControl(p.timeControl);
    if (p.fromFen || !ritmo || p.myElo === undefined) continue;
    if (p.origin !== 'lichess' && p.origin !== 'chesscom') continue; // Lucas Chess and the like do not have a site scale
    const chave = `${p.origin}|${ritmo}`;
    const g = grupos.get(chave) ?? { origin: p.origin, pace: ritmo, items: [] };
    g.items.push({ when: `${p.date} ${p.utcTime ?? ''}`, elo: p.myElo });
    grupos.set(chave, g);
  }
  return [...grupos.values()]
    .filter((g) => g.items.length >= MIN_RATING)
    .map((g) => {
      const itens = g.items.sort((a, b) => a.when.localeCompare(b.when));
      const ultimo = itens[itens.length - 1]!;
      return {
        origin: g.origin,
        pace: g.pace,
        current: ultimo.elo,
        currentDate: ultimo.when.trim().split(' ')[0]!,
        antes: itens.length > WINDOW_VARIATION ? itens[itens.length - 1 - WINDOW_VARIATION]!.elo : undefined,
        games: itens.length,
      };
    })
    .sort((a, b) => b.games - a.games);
}
