import type { ProfileGame } from './profile';

/**
 * "What if you converted more?": how the overall score and the estimated strength would change if more of the games with
 * a big advantage were won. A rough estimate with the Elo formula, against the same opponents, changing nothing else.
 */
export interface Scenario {
  /** share of the games with a big advantage that are won (0 to 1) */
  conversion: number;
  /** overall score (0 to 1) */
  score: number;
  strength: number;
}

export interface WhatIf {
  ahead: number;
  won: number;
  today: Scenario;
  better: Scenario;
  /** the goal (a round hundred above today's strength) and what it would take (undefined: not reachable by conversion alone) */
  target: number;
  /** the goals that can be chosen: round hundreds above today's strength */
  options: number[];
  needed?: Scenario;
}

const BIG_ADVANTAGE = 300;
/** The middle scenario: 8 points more of conversion. */
export const STEP = 0.08;
const MIN_GAMES = 50;
const MIN_AHEAD = 20;

const strengthOf = (score: number, opponents: number): number => Math.round(opponents + 400 * Math.log10(score / (1 - score)));

/** How many goals the box offers. */
const OPTIONS = 6;

/** `chosen` is the goal the user picked; it counts only while it is still above today's strength. */
export function whatIf(games: ProfileGame[], chosen?: number): WhatIf | undefined {
  const rated = games.filter((p) => p.result !== 'unknown' && p.opponentElo !== undefined);
  const ahead = rated.filter((p) => p.peak !== null && p.peak >= BIG_ADVANTAGE);
  const won = ahead.filter((p) => p.result === 'win').length;
  if (rated.length < MIN_GAMES || ahead.length < MIN_AHEAD || won === ahead.length) return undefined;
  const points = rated.reduce((s, p) => s + (p.result === 'win' ? 1 : p.result === 'draw' ? 0.5 : 0), 0);
  const score = points / rated.length;
  if (score <= 0 || score >= 1) return undefined;
  const opponents = rated.reduce((s, p) => s + p.opponentElo!, 0) / rated.length;
  // a game that was not won is worth less than a full point more when it was already a draw
  const draws = ahead.filter((p) => p.result === 'draw').length;
  const gain = (ahead.length - won - draws * 0.5) / (ahead.length - won);
  const conversion = won / ahead.length;
  const at = (c: number): Scenario => {
    const s = score + ((c - conversion) * ahead.length * gain) / rated.length;
    return { conversion: c, score: s, strength: strengthOf(s, opponents) };
  };
  const today = at(conversion);
  const first = Math.floor(today.strength / 100) * 100 + 100;
  const target = chosen !== undefined && chosen % 100 === 0 && chosen > today.strength ? chosen : Math.ceil((today.strength + 50) / 100) * 100;
  const options = [...new Set([...Array.from({ length: OPTIONS }, (_, i) => first + i * 100), target])].sort((a, b) => a - b);
  const targetScore = 1 / (1 + 10 ** (-(target - opponents) / 400));
  const needed = conversion + ((targetScore - score) * rated.length) / (ahead.length * gain);
  return {
    ahead: ahead.length,
    won,
    today,
    better: at(Math.min(1, conversion + STEP)),
    target,
    options,
    needed: needed <= 1 ? at(needed) : undefined,
  };
}
