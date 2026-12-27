import type { ImportResult, GameSummary } from '../core/library';
import type { PreviewFilter, PreviewRecord } from '../core/preview';
import type { EnginesState, EngineFamily, EngineConfig, SearchResult, TestResult } from '../core/engines';
import type { Evaluation, GameDetail, MoveDetail, Variation, VariationMove } from '../core/gameDetail';
import type { Config, ConfigEntry, GamePreferences } from '../core/config';
import type { Annotation, Tag } from '../core/annotations';
import type { ProfileGame } from '../core/profile';
import type { ProfilesView } from '../core/profiles';
import type { ChessLogResult } from '../core/chesslog';
import type { QueueState } from '../core/queue';
import type { ExportResult, RestoreResult } from '../core/portability';
import type { ScreenPrefs } from '../core/screenPrefs';
import type { ClocksResult } from '../core/extras';

/** The result of loading the example games; `missing` = the file did not come with the program. */
export type ExamplesResult = { added: number; duplicates: number } | { error: 'missing' };

export interface ImportPreview {
  records: PreviewRecord[];
  /** the minimum moves per player from Settings, to start the preview */
  minMoves: number;
}
export type PreviewResponse = { preview: ImportPreview } | { result: ImportResult };

/** What the screen (renderer) can ask of the main process. */
export interface BlunderFindApi {
  list(): Promise<GameSummary[]>;
  /** moves, positions, evaluations and comments; throws if the game cannot be rebuilt */
  detail(id: string): Promise<GameDetail>;
  /** after a move chosen at a position: the engine's reply and my best moves there */
  continueLine(fen: string, uci: string): Promise<import('../core/analysis').Continuation>;
  /** a move and what the engine expects after it, as far as it is forced */
  engineLine(fen: string, uci: string): Promise<import('../core/analysis').ForcingLine>;
  importarArquivos(): Promise<ImportResult | null>;
  importarPasta(): Promise<ImportResult | null>;
  importText(texto: string, asStudy?: boolean): Promise<ImportResult>;
  /** deletes a game from the library; false when it was not there */
  /** to the Studies (true) or back to the user's games */
  setStudy(id: string, on: boolean): Promise<boolean>;
  deleteGame(id: string): Promise<boolean>;
  /** saves one game as a PGN with my notes in it; returns the file, or null if canceled */
  exportGame(id: string): Promise<string | null>;
  /** all my games (not the studies) in one PGN file; null if canceled */
  exportAllPgn(): Promise<{ games: number; file: string } | null>;
  /** changes header values (White, Black, Event, Date, Result, Site, Round); returns the game's new id */
  editGame(id: string, edits: Record<string, string>): Promise<string>;
  /**
   * Import with a preview: chooses the files (or the folder) and reads everything superficially, without importing.
   * Small files go straight in (`resultado`); large ones come back as `previa`, and only `confirmarImportacao` really
   * imports. Null = canceled.
   */
  prepareImport(origem: 'arquivos' | 'pasta'): Promise<PreviewResponse | null>;
  confirmarImportacao(filtro: PreviewFilter, asStudy?: boolean): Promise<ImportResult>;
  cancelarImportacao(): Promise<void>;
  examples: {
    /**
     * Adds the example games (with the analysis ready) to the library; it does not touch the settings or the
     * statistics.
     */
    carregar(): Promise<ExamplesResult>;
  };
  /** progress of the id correction of an old library (it happens only once, at the first opening after the update) */
  aoAtualizarBiblioteca(ouvinte: (p: { done: number; total: number }) => void): void;
  /** progress of a large import (the window stays free while it runs) */
  aoProgressoImportacao(ouvinte: (p: { file: number; files: number; done: number; total: number }) => void): void;
  manual: {
    /** opens the discoveries guide in the browser; returns empty text if it worked, or the reason if it failed */
    open(): Promise<string>;
    /** opens the user manual (PDF) of the screen's language; empty text if it worked */
    openUserManual(): Promise<string>;
  };
  /** The About window: version and, only when the user clicks, a check for a newer version. */
  about: {
    /** the version of this program, e.g. "1.1.0" */
    version(): Promise<string>;
    /** asks GitHub (read only, nothing is sent) for the latest published version; never downloads or installs anything */
    checkUpdate(): Promise<{ status: 'newer' | 'current'; latest: string } | { status: 'error' }>;
    /** opens a fixed project page in the browser; empty text if it worked */
    openLink(key: 'releases' | 'site' | 'issues'): Promise<string>;
  };
  /** Profiles: separate workspaces (games, analyses, notes, "my names"); the screen reloads after a change. */
  profiles: {
    state(): Promise<ProfilesView>;
    create(name: string): Promise<ProfilesView>;
    switchTo(id: string): Promise<ProfilesView>;
    rename(id: string, name: string): Promise<ProfilesView>;
    remove(id: string): Promise<ProfilesView>;
  };
  seeable: {
    /** null when there is no Maia among the engines */
    search(games: { id: string; side: 'white' | 'black' }[], rating: number): Promise<{ level: number; errors: import('../core/seeable').SeeableError[] } | null>;
    /** what the last searches found, without searching again */
    saved(): Promise<import('../core/seeable').SeeableError[]>;
    onProgress(listener: (p: { done: number; total: number }) => void): void;
  };
  profile: {
    /**
     * a light record per game of YOURS (the screen filters, adds up and diagnoses); the first time it computes
     * everything
     */
    games(): Promise<ProfileGame[]>;
    /** the same records of another profile, to show its percentages beside the current ones */
    compare(id: string): Promise<ProfileGame[]>;
    /** how many games were recomputed so far (only while something is being recomputed, not on a cache hit) */
    onProgress(listener: (p: { done: number; total: number }) => void): void;
  };
  annotations: {
    tags(): Promise<Tag[]>;
    /** updates only the given fields (labels, notes, Take Take Take...) and returns the saved annotation */
    save(id: string, parcial: Partial<Annotation>): Promise<Annotation>;
  };
  chesslog: {
    /** opens the ChessLog .json backup picker and imports; null if the user cancels */
    importar(): Promise<ChessLogResult | null>;
  };
  extras: {
    /**
     * reads a PGN (e.g. the Lichess export with the clocks) and stores only the times of the games that already
     * exist; null if canceled
     */
    importarRelogios(args: { title: string; filter: string }): Promise<ClocksResult | null>;
  };
  portability: {
    /**
     * saves everything (games, annotations, analyses, settings) in one file to carry to another computer; null if
     * canceled
     */
    exportar(args: { screenPrefs: ScreenPrefs; title: string; filter: string }): Promise<ExportResult | null>;
    /**
     * reads a backup and merges it into what already exists, deleting nothing; { erro } if the file is not a backup;
     * null if canceled
     */
    restaurar(args: { title: string; filter: string }): Promise<RestoreResult | { error: 'invalid' } | null>;
  };
  report: {
    /** saves the page as a PDF (only the report appears, through the print style); null if canceled */
    /** `complete` only changes the suggested file name, so one report does not cover the other */
    pdf(args: { title: string; filter: string; complete?: boolean }): Promise<{ bytes: number } | null>;
  };
  window: {
    /** Ctrl + mouse wheel: +1 zooms the interface in, -1 zooms it out */
    zoom(delta: number): void;
  };
  config: {
    get(): Promise<Config>;
    save(parcial: ConfigEntry): Promise<Config>;
  };
  analysis: {
    /** puts games in the analysis queue (one at a time, in the background) */
    iniciar(ids: string[]): Promise<QueueState>;
    cancel(): Promise<void>;
    state(): Promise<QueueState>;
    aoMudar(ouvinte: (estado: QueueState) => void): void;
    aoConcluir(ouvinte: (id: string) => void): void;
    /** reads the critical moves of an analyzed game again with a deeper search; resolves with how many were deepened */
    deepen(id: string, depth: number): Promise<number>;
    cancelDeep(): Promise<void>;
    onDeepProgress(listener: (p: { done: number; total: number }) => void): void;
  };
  game: {
    /** opens the opponent's engine (it stays open until `encerrar`); `elo` limits engines that accept it */
    iniciar(opcoes: { engineId: string; elo?: number }): Promise<{ name: string; family: EngineFamily }>;
    /** asks for the engine's move after `lances` (UCI), from the starting position or from `fenInicial` */
    lanceDoMotor(entrada: { moves: string[]; initialFen?: string }): Promise<{ uci: string; cp?: number; mate?: number }>;
    finish(): Promise<void>;
    /** saves the game in the library and, if requested, enters it in the analysis queue */
    save(entrada: { pgn: string; analyze: boolean }): Promise<{ id: string }>;
  };
  engines: {
    list(): Promise<EnginesState>;
    escolherPasta(): Promise<SearchResult | null>;
    procurarDeNovo(): Promise<SearchResult | null>;
    add(): Promise<SearchResult | null>;
    testar(id: string): Promise<TestResult>;
    remove(id: string): Promise<void>;
  };
}

export type {
  ClocksResult, ExportResult, RestoreResult, ScreenPrefs,
  ProfileGame, Annotation, Tag, ChessLogResult,
  Evaluation, Config, GameDetail, ConfigEntry, QueueState, EnginesState, EngineFamily, MoveDetail, Variation, VariationMove,
  EngineConfig, GamePreferences, SearchResult, ImportResult, TestResult, GameSummary,
};
