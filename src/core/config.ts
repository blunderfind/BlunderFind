import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { LANGUAGES, type LanguagePreference } from './i18n';
import type { EngineFamily } from './engines';
import type { GoLimit } from './uci';
import { fromLegacy } from './legacyKeys';

/** What was chosen in the last game against an engine (the screen shows the same choice again). */
export interface GamePreferences {
  engineId?: string;
  color: 'w' | 'b' | 'r';
  /** "10+6" or "none" */
  time: string;
  elo?: number;
  analyze: boolean;
}

export const DEFAULT_GAME: GamePreferences = { color: 'w', time: '10+6', analyze: true };

export interface Config {
  /** names you play under (Lichess, Chess.com, Lucas...); the app turns the board to your side */
  myNames: string[];
  /** engine used for the analysis; empty = the first Stockfish found */
  analysisEngineId?: string;
  /** depth for classical engines (Stockfish, Patricia...) */
  depth: number;
  /** how many best lines to keep per position (3 allows measuring the "top-3") */
  multipv: number;
  /** nodes per position for neural-network engines (Lc0) */
  lc0Nodes: number;
  /** when choosing a piece, show where it can go (off = training without hints) */
  showDestinations: boolean;
  /** choices on the Play screen */
  game: GamePreferences;
  /** interface language; "auto" follows the system language */
  language: LanguagePreference;
  /** the letters of the pieces in the moves shown on screen; "auto" follows the interface language */
  notation: LanguagePreference;
  /** when importing, ignore games with fewer moves than this per player (0 = import everything) */
  minMovesImport: number;
  /** how many games to analyze at the same time (0 = automatic, according to the machine's processors) */
  parallelAnalyses: number;
}

export const DEFAULT_CONFIG: Config = {
  language: 'auto',
  notation: 'auto',
  minMovesImport: 15,
  parallelAnalyses: 0,
  myNames: [],
  depth: 14,
  multipv: 3,
  lc0Nodes: 800,
  showDestinations: false,
  game: DEFAULT_GAME,
};

/** Partial configuration: it may bring only some fields (and only part of the Play choices). */
export type ConfigEntry = Partial<Omit<Config, 'game'>> & { game?: Partial<GamePreferences> };

function normalizeGame(entrada: Partial<GamePreferences> | undefined, base: GamePreferences): GamePreferences {
  const j = { ...base, ...(entrada ?? {}) };
  const elo = Math.round(Number(j.elo));
  return {
    engineId: j.engineId ? String(j.engineId) : undefined,
    color: j.color === 'b' || j.color === 'r' ? j.color : 'w',
    time: /^(sem|\d+\+\d+)$/.test(String(j.time)) ? String(j.time) : DEFAULT_GAME.time,
    elo: Number.isFinite(elo) && elo >= 1000 && elo <= 3200 ? elo : undefined,
    analyze: j.analyze === undefined ? DEFAULT_GAME.analyze : Boolean(j.analyze),
  };
}

const integer = (v: unknown, min: number, max: number, padrao: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : padrao;
};

/** Accepts any object and returns a valid configuration (out-of-range values are corrected). */
export function normalize(entrada: ConfigEntry | undefined, base: Config = DEFAULT_CONFIG): Config {
  const e = entrada ?? {};
  const nomes = Array.isArray(e.myNames) ? e.myNames : base.myNames;
  const unicos = new Map<string, string>();
  for (const n of nomes) {
    const limpo = String(n).trim();
    if (limpo && !unicos.has(limpo.toLowerCase())) unicos.set(limpo.toLowerCase(), limpo);
  }
  const id = e.analysisEngineId ?? base.analysisEngineId;
  return {
    myNames: [...unicos.values()].slice(0, 20),
    analysisEngineId: id ? String(id) : undefined,
    depth: integer(e.depth ?? base.depth, 6, 30, base.depth),
    multipv: integer(e.multipv ?? base.multipv, 1, 5, base.multipv),
    lc0Nodes: integer(e.lc0Nodes ?? base.lc0Nodes, 1, 100000, base.lc0Nodes),
    showDestinations: e.showDestinations === undefined ? base.showDestinations : Boolean(e.showDestinations),
    game: normalizeGame(e.game, base.game),
    language: LANGUAGES.find((i) => i === (e.language ?? base.language)) ?? 'auto',
    notation: LANGUAGES.find((i) => i === (e.notation ?? base.notation)) ?? 'auto',
    minMovesImport: integer(e.minMovesImport ?? base.minMovesImport, 0, 60, base.minMovesImport),
    parallelAnalyses: integer(e.parallelAnalyses ?? base.parallelAnalyses, 0, 8, base.parallelAnalyses),
  };
}

export function isMyName(nome: string, c: Config): boolean {
  const n = nome.trim().toLowerCase();
  return c.myNames.some((m) => m.toLowerCase() === n);
}

/** Maia plays with 1 node ("human" play); Lc0 uses nodes; the others use depth. */
export function analysisLimit(familia: EngineFamily, c: Config): GoLimit {
  if (familia === 'maia') return { nodes: 1 };
  if (familia === 'lc0') return { nodes: c.lc0Nodes };
  return { depth: c.depth };
}

export class ConfigFile {
  private current: Config = DEFAULT_CONFIG;

  constructor(private readonly caminho?: string) {
    if (caminho && existsSync(caminho)) {
      try {
        this.current = normalize(fromLegacy<ConfigEntry>(JSON.parse(readFileSync(caminho, 'utf8'))));
      } catch {
        // corrupted file: back to the default
      }
    }
  }

  get(): Config {
    return this.current;
  }

  /** Updates only the given fields. */
  save(parcial: ConfigEntry): Config {
    this.current = normalize({ ...this.current, ...parcial }, this.current);
    if (this.caminho) {
      mkdirSync(dirname(this.caminho), { recursive: true });
      writeFileSync(`${this.caminho}.tmp`, JSON.stringify(this.current, null, 2), 'utf8');
      renameSync(`${this.caminho}.tmp`, this.caminho);
    }
    return this.current;
  }
}
