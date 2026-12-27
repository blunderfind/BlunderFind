import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { splitPgn, readGame, withHeaders, readGames, splitHeaders, IDS_VERSION, type ImportFailure, type Origin, type Game, STUDY_HEADER } from './pgn';
import { reasonOut, type PreviewFilter, type PreviewRecord } from './preview';
import { readPreview, partRecord } from './previewReading';
import { fromLegacy } from './legacyKeys';
import { translatableError } from './i18n';
import { takeNotes, type SharedNote } from './sharedNotes';

export interface ImportResult {
  read: number;
  added: number;
  duplicates: number;
  failures: ImportFailure[];
  /** games too short, ignored on purpose (only when the import asks for a minimum number of moves) */
  tooShort?: number;
  /** ignored on purpose for not passing the preview filter (pace or period) */
  filteredOut?: number;
  /** the id of the last game read (new or already there): what the screen opens after pasting a single game */
  openId?: string;
  /** moves the pasted text left ambiguous and the program chose ("Nd2 -> Nbd2") */
  warnings?: string[];
}

export interface ImportOptions {
  /** ignores games with fewer moves than this per player (0 or absent = import everything) */
  minMoves?: number;
  /** the filter chosen in the preview (paces, period and minimum moves); it takes the place of `minLances` */
  filter?: PreviewFilter;
  /** the games go to the Studies (not the user's own games): every one gets in, whatever the filters */
  asStudy?: boolean;
}

/** The header that marks the example games (the value does not matter). */
export const EXAMPLE_HEADER = 'BlunderFindExample';

/** The game's code on Lichess, read from the header without decoding the moves. */
const lichessCode = (cab: Record<string, string>): string | undefined =>
  cab['GameId'] ?? /lichess\.org\/(?:game\/)?(\w{8})\b/.exec(cab['Site'] ?? cab['Link'] ?? '')?.[1];

/** Data for the list on screen (without the PGN text, which can be large). */
export interface GameSummary {
  id: string;
  white: string;
  black: string;
  date: string;
  result: string;
  plies: number;
  evals: number;
  origin: Origin;
  /** already analyzed by the app itself (filled in by the main process) */
  analyzed?: boolean;
  /** variation: started from a position of another game (old library games do not have this field) */
  fromFen?: boolean;
  /** the user's labels (filled in by the main process) */
  tags?: string[];
  /** has a note or a Take Take Take summary */
  hasNotes?: boolean;
  /** the pace as it comes in the PGN ("300+0"); absent when the file does not say */
  timeControl?: string;
  /** example game that ships with the program: kept out of the statistics and the analysis queue */
  example?: boolean;
  /** an author's annotated game (a study): read, not analyzed; kept out of the statistics and the analysis queue */
  study?: boolean;
  /** the study's own title (the PGN's Event), when it has one */
  title?: string;
}

interface Arquivo {
  version: 1;
  /** the id formula the games were saved with (absent = very old) */
  idsVersion?: number;
  games: Game[];
}

/**
 * The local library of games, stored in a JSON file. (It is isolated in this class so it can be swapped for SQLite
 * later without touching the rest.)
 */
export class Library {
  private games = new Map<string, Game>();
  /** called with the shared notes found in an imported game (they are kept beside the game, not inside its PGN) */
  onNotes?: (id: string, notes: SharedNote[]) => void;
  private idsVersion = IDS_VERSION;

  constructor(private readonly caminho?: string) {
    if (caminho && existsSync(caminho)) {
      try {
        const dados = fromLegacy<Arquivo>(JSON.parse(readFileSync(caminho, 'utf8')));
        for (const p of dados.games ?? []) this.games.set(p.id, p);
        this.idsVersion = typeof dados.idsVersion === 'number' ? dados.idsVersion : this.games.size === 0 ? IDS_VERSION : 0;
      } catch {
        // corrupted file: start empty, the original stays as it is until the next save
      }
    }
  }

  importText(texto: string): ImportResult {
    const comNotas: { pgn: string; notes: SharedNote[] }[] = splitPgn(texto).map(takeNotes);
    const { games: partidas, failures: falhas } = readGames(comNotas.map((p) => p.pgn).join('\n\n'));
    for (const parte of comNotas.filter((p) => p.notes.length > 0)) {
      try {
        this.onNotes?.(readGame(parte.pgn).id, parte.notes);
      } catch {
        // the game itself is reported as a failure
      }
    }
    let novas = 0;
    for (const p of partidas) {
      if (this.games.has(p.id)) continue;
      this.games.set(p.id, p);
      novas++;
    }
    if (novas > 0) this.save();
    return { read: partidas.length + falhas.length, added: novas, duplicates: partidas.length - novas, failures: falhas };
  }

  /**
   * Imports in batches, without freezing the window, and reports progress. Short games (fewer than `minLances` per
   * player) are ignored before decoding; Lichess games already here are recognized by their code, without decoding.
   * That is why re-importing a whole history takes seconds.
   */
  async importTextAsync(
    texto: string,
    opcoes: ImportOptions = {},
    aoProgresso?: (feitas: number, total: number) => void,
  ): Promise<ImportResult> {
    const partes = splitPgn(texto);
    const resultado: ImportResult = { read: partes.length, added: 0, duplicates: 0, failures: [], tooShort: 0, filteredOut: 0 };
    const filter: PreviewFilter = opcoes.filter ?? { minMoves: opcoes.minMoves };
    const filtrando = !opcoes.asStudy && Boolean(filter.minMoves || filter.timeControls || filter.from || filter.until);
    const lichess = this.lichessCodes();
    let desdeAPausa = 0;
    let motivo: ReturnType<typeof reasonOut>;
    for (const [i, parte] of partes.entries()) {
      const codigo = lichessCode(splitHeaders(parte).header);
      // a game that brings someone's notes is always read: the notes are the reason it was sent
      const { pgn: semNotas, notes } = takeNotes(parte);
      const limpa = opcoes.asStudy ? withHeaders(semNotas, { [STUDY_HEADER]: '1' }) : semNotas;
      if (codigo && lichess.has(codigo) && notes.length === 0) {
        resultado.duplicates++;
      } else if (filtrando && notes.length === 0 && (motivo = reasonOut(partRecord(parte), filter))) {
        // the same criterion as the preview: that is why the number shown there is the one that gets in
        if (motivo === 'curta') resultado.tooShort = (resultado.tooShort ?? 0) + 1;
        else resultado.filteredOut = (resultado.filteredOut ?? 0) + 1;
      } else {
        try {
          const p = readGame(limpa);
          // the same Lichess game may come with other headers: the notes go to the one already here
          const jaTem = this.games.has(p.id) ? p.id : codigo && lichess.has(codigo) ? [...this.games.values()].find((g) => lichessCode(g.headers) === codigo)?.id : undefined;
          resultado.openId = jaTem ?? p.id;
          if (jaTem) {
            resultado.duplicates++;
          } else {
            this.games.set(p.id, p);
            resultado.added++;
          }
          if (notes.length > 0) this.onNotes?.(jaTem ?? p.id, notes);
          if (codigo) lichess.add(codigo);
        } catch (e) {
          resultado.failures.push({ index: i + 1, reason: e instanceof Error ? (e.message.split('\n')[0] ?? 'erro') : 'erro' });
        }
      }
      if (++desdeAPausa >= 15) {
        desdeAPausa = 0;
        aoProgresso?.(i + 1, partes.length);
        await new Promise<void>((ok) => setImmediate(ok)); // deixa a janela respirar
      }
    }
    aoProgresso?.(partes.length, partes.length);
    if (resultado.added > 0) this.save();
    return resultado;
  }

  /** The library was saved with an older id formula and needs `corrigirIds`. */
  get needsIdFix(): boolean {
    return this.idsVersion < IDS_VERSION;
  }

  /**
   * Recomputes each game's id with today's formula. Games saved by old versions of the program have an id that does
   * not match what the text gives today, and that would break the backup round trip (the game would come back
   * duplicated and without its analysis). Returns what changed (old id → new id) so the program can move analyses,
   * annotations and clocks. `antesDeGravar` runs after the map is ready and before the library is saved: if the
   * program closes in the middle, the next opening redoes the computation and what was already moved is still right.
   */
  async fixIds(
    antesDeGravar?: (mudou: Map<string, string>) => void,
    aoProgresso?: (feitas: number, total: number) => void,
  ): Promise<Map<string, string>> {
    const mudou = new Map<string, string>();
    const relidas = new Map<string, Game>();
    let feitas = 0;
    for (const p of this.games.values()) {
      try {
        const nova = readGame(p.pgn);
        relidas.set(p.id, nova);
        if (nova.id !== p.id) mudou.set(p.id, nova.id);
      } catch {
        // a game that no longer opens: left as it is
      }
      if (++feitas % 25 === 0) {
        aoProgresso?.(feitas, this.games.size);
        await new Promise<void>((ok) => setImmediate(ok)); // deixa o programa respirar
      }
    }
    antesDeGravar?.(mudou);
    const depois = new Map<string, Game>();
    for (const [id, p] of this.games) {
      const nova = relidas.get(id) ?? p; // reads everything again: the fields also end up as today's code computes them
      if (!depois.has(nova.id)) depois.set(nova.id, nova);
    }
    this.games = depois;
    this.idsVersion = IDS_VERSION;
    this.save();
    return mudou;
  }

  /** The preview of a PGN text: one record per game, importing nothing. */
  preview(texto: string): PreviewRecord[] {
    const lichess = this.lichessCodes();
    return readPreview(texto, (cab) => {
      const c = lichessCode(cab);
      return c !== undefined && lichess.has(c);
    });
  }

  private lichessCodes(): Set<string> {
    const codigos = new Set<string>();
    for (const p of this.games.values()) {
      const c = lichessCode(p.headers);
      if (c) codigos.add(c);
    }
    return codigos;
  }

  /** Newest first: by date, and within the same day by the time of the game (UTCTime) when the PGN has it. */
  list(): GameSummary[] {
    const time = (id: string): string => this.games.get(id)?.headers['UTCTime'] ?? '';
    return [...this.games.values()]
      .map(({ id, white: white, black: black, date: date, result: result, plies, evals, origin: origin, fromFen: deFen, study, headers: cabecalhos }) => ({
        id, white: white, black: black, date: date, result: result, plies, evals, origin: origin, fromFen: deFen ?? false, timeControl: cabecalhos['TimeControl'],
        example: cabecalhos[EXAMPLE_HEADER] !== undefined,
        ...(study ? { study: true, title: cabecalhos['Event'] && cabecalhos['Event'] !== '?' ? cabecalhos['Event'] : undefined } : {}),
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || time(b.id).localeCompare(time(a.id)) || a.id.localeCompare(b.id));
  }

  get(id: string): Game | undefined {
    return this.games.get(id);
  }

  /** Moves a game to the Studies, or back to the user's games. The id does not change: analysis and notes stay. */
  setStudy(id: string, on: boolean): boolean {
    const atual = this.games.get(id);
    if (!atual) return false;
    this.games.set(id, { ...readGame(withHeaders(atual.pgn, { [STUDY_HEADER]: on ? '1' : '0' })), id });
    this.save();
    return true;
  }

  /** Deletes a game from the library. Its analysis and notes are cleaned up when the program next starts. */
  remove(id: string): boolean {
    const had = this.games.delete(id);
    if (had) this.save();
    return had;
  }

  /**
   * Changes header values of a game (names, date, event, result...). The id comes from the headers, so it changes too:
   * the caller moves the analysis, notes and clocks from the old id to the new one. Throws if another game already has
   * the new id (it would be a duplicate).
   */
  edit(id: string, edits: Record<string, string>): { oldId: string; newId: string } {
    const atual = this.games.get(id);
    if (!atual) throw translatableError('err.game_not_found_lib');
    const nova = readGame(withHeaders(atual.pgn, edits));
    if (nova.id !== id && this.games.has(nova.id)) throw translatableError('err.edit_duplicate');
    // the example mark and the origin do not change with an edit
    this.games.delete(id);
    this.games.set(nova.id, nova);
    this.save();
    return { oldId: id, newId: nova.id };
  }

  /** All the games in full (with the PGN), for the "change computer" backup. */
  allGames(): Game[] {
    return [...this.games.values()];
  }

  get size(): number {
    return this.games.size;
  }

  private save(): void {
    if (!this.caminho) return;
    mkdirSync(dirname(this.caminho), { recursive: true });
    const tmp = `${this.caminho}.tmp`;
    const dados: Arquivo = { version: 1, idsVersion: this.idsVersion, games: [...this.games.values()] };
    writeFileSync(tmp, JSON.stringify(dados), 'utf8');
    renameSync(tmp, this.caminho);
  }
}
