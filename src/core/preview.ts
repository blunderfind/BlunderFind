/**
 * Import preview: each game in the file becomes a small record (the reading is in previaLeitura.ts). The UI counts
 * and filters these records on the spot, and the importer applies exactly the same filter, so the number the preview
 * shows is the number that gets in. This file uses nothing from Node, so the UI can use it.
 */
export interface PreviewRecord {
  /** pace as it comes in the PGN ("300+0"); "-" when the file does not say */
  timeControl: string;
  plyCount: number;
  /** "2025-03"; empty when the date is unknown */
  month: string;
  /** already in the library (recognized by the Lichess code) */
  exists: boolean;
  /** the PGN carries each move's clock */
  clock: boolean;
  /**
   * a study, not a played game: it starts from a position (FEN) or carries variations. Such a game is short on purpose
   * (an author's example), so the minimum of moves does not apply to it.
   */
  study?: boolean;
}

export interface PreviewFilter {
  /** paces that get in; absent = all */
  timeControls?: string[];
  /** minimum moves per player (0 or absent = no minimum) */
  minMoves?: number;
  /** first and last month that get in ("2025-01"); absent = no limit */
  from?: string;
  until?: string;
}

export const NO_PACE = '-';

/** "2026.10.30" → "2026-10"; empty when the date is unknown ("????.??.??"). */
export const monthOfDate = (data: string): string => {
  const m = /^(\d{4})\.(\d{2})/.exec(data);
  return m ? `${m[1]}-${m[2]}` : '';
};

/**
 * The pace's base time in seconds ("300+3" → 300); undefined when it is not a timed pace (no pace, correspondence).
 */
export function timeControlBase(controle: string): number | undefined {
  const m = /^(\d+)(?:\+\d+)?$/.exec(controle);
  return m ? Number(m[1]) : undefined;
}

/**
 * Why the game is left out, or null when it gets in. "existe" is not a filter: it is already here and is never
 * redone.
 */
export function reasonOut(r: PreviewRecord, f: PreviewFilter): 'existe' | 'curta' | 'filtro' | null {
  if (r.exists) return 'existe';
  const minMeios = Math.max(0, (f.minMoves ?? 0) * 2 - 1);
  if (r.plyCount < minMeios && !r.study) return 'curta';
  if (f.timeControls && !f.timeControls.includes(r.timeControl)) return 'filtro';
  if (f.from && (r.month === '' || r.month < f.from)) return 'filtro';
  if (f.until && (r.month === '' || r.month > f.until)) return 'filtro';
  return null;
}

export const passes = (r: PreviewRecord, f: PreviewFilter): boolean => reasonOut(r, f) === null;

/** The file's paces (only of the new games), from the shortest to the longest, with how many games each has. */
export function pacesOfFile(registros: PreviewRecord[], f: PreviewFilter): { timeControl: string; games: number }[] {
  // each pace's count respects the other filters, so the numbers on screen add up to the total
  const semRitmo: PreviewFilter = { ...f, timeControls: undefined };
  const contagem = new Map<string, number>();
  for (const r of registros) {
    if (r.exists) continue;
    contagem.set(r.timeControl, (contagem.get(r.timeControl) ?? 0) + (passes(r, semRitmo) ? 1 : 0));
  }
  const ordem = (c: string): number => {
    const m = /^(\d+)(?:\+(\d+))?$/.exec(c);
    if (m) return Number(m[1]) + Number(m[2] ?? 0) * 40 / 1000; // the addition only breaks ties
    return c === NO_PACE ? 1e9 : 1e8; // correspondence and the like come after the timed paces
  };
  return [...contagem.entries()].sort((a, b) => ordem(a[0]) - ordem(b[0]) || a[0].localeCompare(b[0])).map(([timeControl, games]) => ({ timeControl: timeControl, games: games }));
}

/**
 * The paces that get in by default: 5 minutes or more, the ones with no pace and correspondence (anything shorter
 * does not teach the basics).
 */
export function defaultPaces(registros: PreviewRecord[]): string[] {
  const all = new Set(registros.filter((r) => !r.exists).map((r) => r.timeControl));
  return [...all].filter((c) => {
    const base = timeControlBase(c);
    return base === undefined || base >= 300;
  });
}

export function monthsOfFile(registros: PreviewRecord[]): string[] {
  return [...new Set(registros.filter((r) => !r.exists && r.month).map((r) => r.month))].sort();
}

export interface PreviewCount {
  enter: number;
  exist: number;
  tooShort: number;
  filteredOut: number;
  withClock: number;
  /** positions to analyze if the user analyzes all the games that get in (one per half-move, plus the initial one) */
  positions: number;
}

export function count(registros: PreviewRecord[], f: PreviewFilter): PreviewCount {
  const c: PreviewCount = { enter: 0, exist: 0, tooShort: 0, filteredOut: 0, withClock: 0, positions: 0 };
  for (const r of registros) {
    const motivo = reasonOut(r, f);
    if (motivo === 'existe') c.exist++;
    else if (motivo === 'curta') c.tooShort++;
    else if (motivo === 'filtro') c.filteredOut++;
    else {
      c.enter++;
      c.positions += r.plyCount + 1;
      if (r.clock) c.withClock++;
    }
  }
  return c;
}

/**
 * Days per move of a correspondence pace: "1/259200" (1 move every 259200 s) → 3. Undefined when it is not a whole
 * number of days for one move (other forms keep the generic "Correspondence" label).
 */
export function correspondenceDays(controle: string): number | undefined {
  const m = /^(\d+)\/(\d+)$/.exec(controle);
  if (!m || Number(m[1]) !== 1) return undefined;
  const seconds = Number(m[2]);
  return seconds > 0 && seconds % 86400 === 0 ? seconds / 86400 : undefined;
}

/** "300+3" as chess people read it: "5+3"; under 1 minute, "30s+0". */
export function controlLabel(controle: string): string | undefined {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(controle);
  if (!m) return undefined;
  const base = Number(m[1]);
  const inc = Number(m[2] ?? 0);
  return base < 60 || base % 60 !== 0 ? `${base}s+${inc}` : `${base / 60}+${inc}`;
}
