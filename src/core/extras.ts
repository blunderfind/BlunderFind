import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseMoves } from './gameDetail';
import type { Library } from './library';
import { splitPgn, readGame, splitHeaders } from './pgn';
import { fromLegacy } from './legacyKeys';

/**
 * Complementary data of a game: information that comes from outside (for example, each move's clock, which Lichess
 * exports separately) and is stored SEPARATELY from the game, the analyses and the annotations. That way it never
 * ruins what the user already has, and new kinds of data can be added in the future: each kind is a "layer" (today
 * only `relogios`). Layers this version does not know are preserved, never deleted.
 */

/**
 * The layers this version knows, each with the function that validates what comes from outside (disk or backup). To
 * add a kind of data in the future: write the validator and register it here; the backup will carry it from then on.
 */
const LAYERS: Record<string, (v: unknown) => unknown | undefined> = {
  clocks: (v) => normalizeClocks(v),
};

/** Keeps only the known and valid layers (a backup comes from outside and is not trusted). */
export function normalizeExtras(v: unknown): Extras | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const saida: Extras = {};
  for (const [camada, valida] of Object.entries(LAYERS)) {
    const valor = valida((v as Record<string, unknown>)[camada]);
    if (valor !== undefined) saida[camada] = valor;
  }
  return Object.keys(saida).length ? saida : undefined;
}

/**
 * The clock of the player who moved after each move, as in the PGN ("0:09:58" or "0:09:58.4"); null where there is
 * none.
 */
export type Clocks = (string | null)[];

export interface Extras {
  clocks?: Clocks;
  /** layers from future versions: left as they are */
  [outra: string]: unknown;
}

const CLOCK_FORMAT = /^\d+:\d{2}:\d{2}(?:\.\d+)?$/;

/** Accepts anything (from disk, from a backup) and returns only well-formed clocks. */
export function normalizeClocks(v: unknown): Clocks | undefined {
  if (!Array.isArray(v) || v.length === 0 || v.length > 2000) return undefined;
  const lista = v.map((x) => (typeof x === 'string' && CLOCK_FORMAT.test(x) ? x : null));
  return lista.some((x) => x !== null) ? lista : undefined;
}

/** The clocks ([%clk ...]) of each move of a PGN; null if the PGN has almost none (fewer than half of the moves). */
export function extractClocks(texto: string): Clocks | null {
  const movimentos = texto.replace(/^(?:\[[^\n]*\]\s*\n)+/, '');
  const lances = parseMoves(movimentos);
  const relogios = lances.map((l) => /\[%clk\s+(\d+:\d{2}:\d{2}(?:\.\d+)?)\]/.exec(l.comment)?.[1] ?? null);
  const quantos = relogios.filter((r) => r !== null).length;
  return lances.length > 0 && quantos * 2 >= lances.length ? relogios : null;
}

interface Arquivo {
  version: 1;
  games: Record<string, Extras>;
}

/** complementos.json: each game's complementary data, by its id. */
export class ExtrasStore {
  private games = new Map<string, Extras>();

  constructor(private readonly caminho?: string) {
    if (caminho && existsSync(caminho)) {
      try {
        const dados = fromLegacy<Partial<Arquivo>>(JSON.parse(readFileSync(caminho, 'utf8')));
        for (const [id, c] of Object.entries(dados.games ?? {})) if (c && typeof c === 'object') this.games.set(id, c);
      } catch {
        // corrupted file: start empty; the original is only replaced on the next save
      }
    }
  }

  get(id: string): Extras | undefined {
    return this.games.get(id);
  }

  all(): Map<string, Extras> {
    return this.games;
  }

  get size(): number {
    return this.games.size;
  }

  /** Stores a game's clocks without touching its other layers. */
  setClocks(id: string, relogios: Clocks): void {
    this.games.set(id, { ...this.games.get(id), clocks: relogios });
  }

  /**
   * Merges layers coming from outside (backup) without overwriting what already exists here: only a layer the game
   * does not have yet comes in. Returns how many games received something.
   */
  merge(outros: Map<string, Extras>): number {
    let mudaram = 0;
    for (const [id, novo] of outros) {
      const current = this.games.get(id) ?? {};
      const final: Extras = { ...current };
      let mudou = false;
      for (const [camada, valor] of Object.entries(novo)) {
        if (final[camada] === undefined) {
          final[camada] = valor;
          mudou = true;
        }
      }
      if (mudou) {
        this.games.set(id, final);
        mudaram++;
      }
    }
    if (mudaram > 0) this.write();
    return mudaram;
  }

  /**
   * Moves the complementary data to the new ids (after `Biblioteca.corrigirIds`); what the new id already has stays.
   */
  renameIds(mudou: Map<string, string>): number {
    let movidos = 0;
    for (const [de, para] of mudou) {
      const antigo = this.games.get(de);
      if (!antigo) continue;
      this.games.delete(de);
      this.games.set(para, { ...antigo, ...this.games.get(para) });
      movidos++;
    }
    if (movidos > 0) this.write();
    return movidos;
  }

  write(): void {
    if (!this.caminho) return;
    mkdirSync(dirname(this.caminho), { recursive: true });
    const dados: Arquivo = { version: 1, games: Object.fromEntries(this.games) };
    writeFileSync(`${this.caminho}.tmp`, JSON.stringify(dados), 'utf8');
    renameSync(`${this.caminho}.tmp`, this.caminho);
  }
}

export interface ClocksResult {
  /** partidas lidas no arquivo */
  read: number;
  /** games that received the clocks now */
  added: number;
  /** already had clocks (in the PGN or from a previous import): not touched */
  alreadyHad: number;
  /** the file has the game, but it is not in the library */
  noGame: number;
  /** the game is there, but the file has no clock for it (or the moves do not match) */
  noClock: number;
}

/**
 * The game's code on Lichess ("0C3jKZCc"), read from the header without decoding the moves (the address may have
 * "/game/").
 */
function lichessId(cab: Record<string, string>): string | undefined {
  return cab['GameId'] ?? /lichess\.org\/(?:game\/)?(\w{8})\b/.exec(cab['Site'] ?? cab['Link'] ?? '')?.[1];
}

/**
 * Reads a PGN (for example, the Lichess export with the clocks) and stores ONLY the clocks of the games already in
 * the library. The game, the analysis and the annotations are not touched. It matches by the game's Lichess code
 * (cheap: it comes in the header, without decoding the moves, so an export with thousands of games goes through in
 * seconds) and, when the file has no such code, by the usual id.
 */
export function importClocks(texto: string, biblioteca: Library, armazem: ExtrasStore): ClocksResult {
  const partes = splitPgn(texto);
  const resultado: ClocksResult = { read: partes.length, added: 0, alreadyHad: 0, noGame: 0, noClock: 0 };
  const porLichess = new Map<string, string>();
  for (const p of biblioteca.allGames()) {
    const l = lichessId(p.headers);
    if (l) porLichess.set(l, p.id);
  }
  for (const parte of partes) {
    const { header: cab } = splitHeaders(parte);
    const lichess = lichessId(cab);
    let alvoId: string | undefined = lichess ? porLichess.get(lichess) : undefined;
    if (!alvoId && !lichess) {
      // no Lichess code in the file: only then is it worth decoding the game to find the usual id
      try {
        const id = readGame(parte).id;
        if (biblioteca.get(id)) alvoId = id;
      } catch {
        // PGN that does not open: counts as "no game" below
      }
    }
    const alvo = alvoId ? biblioteca.get(alvoId) : undefined;
    if (!alvoId || !alvo) {
      resultado.noGame++;
      continue;
    }
    if (armazem.get(alvoId)?.clocks || /\[%clk\s/.test(alvo.pgn)) {
      resultado.alreadyHad++;
      continue;
    }
    const relogios = extractClocks(parte);
    if (!relogios || relogios.length !== alvo.plies) {
      resultado.noClock++;
      continue;
    }
    armazem.setClocks(alvoId, relogios);
    resultado.added++;
  }
  if (resultado.added > 0) armazem.write();
  return resultado;
}