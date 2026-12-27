import { app, BrowserWindow, dialog, ipcMain, Menu, net, screen, shell, type IpcMainInvokeEvent } from 'electron';
import { MIN_WINDOW, DEFAULT_WINDOW, normalizeWindow, normalizeZoom, nextZoom } from '../core/windowState';
import { isLinkKey, LINKS, readLatest, type UpdateResult } from '../core/updates';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { Library, type ImportResult } from '../core/library';
import type { PreviewFilter } from '../core/preview';
import type { PreviewResponse, ExamplesResult } from '../shared/api';
import { ExtrasStore, importClocks, type ClocksResult } from '../core/extras';
import { detailGame } from '../core/gameDetail';
import { readGame, readGames, splitPgn } from '../core/pgn';
import { cleanPastedPgn } from '../core/pasteClean';
import { addNotes, type SharedNote } from '../core/sharedNotes';
import { AnnotationStore, type Annotation } from '../core/annotations';
import { importChessLog, type ChessLogResult } from '../core/chesslog';
import { applyBundle, createBundle, readBundle, InvalidBundle, serialize, type ExportResult, type RestoreResult } from '../core/portability';
import { clearScreenPrefs } from '../core/screenPrefs';
import { createTranslator, translatableError, resolveLanguage, type Translator } from '../core/i18n';
import { writeProfileCache, readProfileCache } from '../core/profileCache';
import { profileRecord } from '../core/profileRecord';
import { shareRecords, WORTH_SHARING } from './profilePool';
import { gameFromSummary, type ProfileGame } from '../core/profile';
import { summarizeGame } from '../core/report';
import { closestMaia, type SeeableError } from '../core/seeable';
import { searchSeeable, type SeeableGame } from '../core/seeableSearch';
import { GameSession } from '../core/session';
import { AnalysisStore, analyzeGame, applyAnalysis, deepenCritical, continueLine, engineLine } from '../core/analysis';
import { ConfigFile, analysisLimit, type Config, type ConfigEntry } from '../core/config';
import { AnalysisQueue } from '../core/queue';
import { parallelAnalyses, threadsPerAnalysis } from '../core/parallel';
import {
  EngineCatalog, discover, inspectExe, testEngine, type EngineConfig, type SearchResult,
} from '../core/engines';
import { fromLegacy } from '../core/legacyKeys';
import { migrateFromOldFolder } from '../core/dataMigration';
import { MAIN_PROFILE, ProfileRegistry, type ProfilesView } from '../core/profiles';

const smoke = process.env['BLUNDERFIND_SMOKE'] === '1';

/**
 * Translates in the main process (file dialog titles) into the language chosen in Settings or, in automatic mode, the
 * system's.
 */
const tm: Translator = (chave, params) => createTranslator(resolveLanguage(config?.get().language, app.getLocale()))(chave, params);
/**
 * window test mode: the 1st run resizes and closes; the 2nd records where the window opened (without showing
 * anything)
 */
const windowTest = process.env['BLUNDERFIND_WINDOW_TEST'];
// alternative data folder (tests)
if (process.env['BLUNDERFIND_DATA']) app.setPath('userData', process.env['BLUNDERFIND_DATA']);
else {
  // portable version: if "portable.txt" exists next to the executable, everything (games, analyses, settings) stays
  // in the "data" folder right there, and the app can be carried on a USB stick. In development (electron.exe) it
  // does not apply.
  const pastaDoExe = dirname(process.execPath);
  const rodandoDoPacote = !/^electron(\.exe)?$/i.test(basename(process.execPath));
  if (rodandoDoPacote && existsSync(join(pastaDoExe, 'portable.txt'))) app.setPath('userData', join(pastaDoExe, 'data'));
  // installed as a Windows package (Microsoft Store): Windows may keep %APPDATA% inside the package and delete it on
  // uninstall, so the games live in a BlunderFind folder in the user's own folder: it survives, and unlike Documents it is not
  // usually synced to a cloud
  else if (rodandoDoPacote && existsSync(join(pastaDoExe, 'AppxManifest.xml'))) {
    const habitual = app.getPath('userData');
    const pastaDados = join(app.getPath('home'), 'BlunderFind');
    mkdirSync(pastaDados, { recursive: true });
    mkdirSync(habitual, { recursive: true });
    // whoever already used the program gets a copy of what they had (the originals stay where they are)
    migrateFromOldFolder(habitual, pastaDados);
    migrateFromOldFolder(join(app.getPath('appData'), 'manoale-chess'), pastaDados);
    app.setPath('sessionData', habitual); // Chromium's caches and screen preferences stay where they were
    app.setPath('userData', pastaDados);
  }
  // the data folder used to carry the app's old name: copy it over once (the old one stays as a backup)
  else migrateFromOldFolder(join(app.getPath('appData'), 'manoale-chess'), app.getPath('userData'));
}
let library: Library;
let catalog: EngineCatalog;
let config: ConfigFile;
let store: AnalysisStore;
let annotationStore: AnnotationStore;
let extrasStore: ExtrasStore;
let registry: ProfileRegistry;
let queue: AnalysisQueue;
let sessao: GameSession | undefined;
let clearProfile: () => void = () => undefined;
let savedWindow: BrowserWindow | null = null;

/** Reads as UTF-8; if there are invalid characters, tries Latin-1 (old PGNs). */
function readText(caminho: string): string {
  const buf = readFileSync(caminho);
  const utf8 = buf.toString('utf8');
  return utf8.includes('�') ? buf.toString('latin1') : utf8;
}

function findPgns(pasta: string, profundidade = 0): string[] {
  const achados: string[] = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    let info;
    try {
      info = statSync(caminho);
    } catch {
      continue;
    }
    if (info.isDirectory()) {
      if (profundidade < 5 && nome !== 'node_modules' && !nome.startsWith('.')) {
        achados.push(...findPgns(caminho, profundidade + 1));
      }
    } else if (/\.pgn$/i.test(nome)) {
      achados.push(caminho);
    }
  }
  return achados;
}

function sum(arquivos: string[]): ImportResult {
  const total: ImportResult = { read: 0, added: 0, duplicates: 0, failures: [] };
  for (const arq of arquivos) {
    const r = library.importText(readText(arq));
    total.read += r.read;
    total.added += r.added;
    total.duplicates += r.duplicates;
    total.failures.push(...r.failures);
  }
  return total;
}

/** Imports files in batches: the window does not freeze and the UI receives the progress. */
async function sumAsync(arquivos: string[]): Promise<ImportResult> {
  const total: ImportResult = { read: 0, added: 0, duplicates: 0, failures: [], tooShort: 0 };
  const minLances = config.get().minMovesImport;
  for (const [i, arq] of arquivos.entries()) {
    const r = await library.importTextAsync(readText(arq), { minMoves: minLances }, (done, de) => {
      savedWindow?.webContents.send('importar:progresso', { file: i + 1, files: arquivos.length, done: done, total: de });
    });
    total.read += r.read;
    total.added += r.added;
    total.duplicates += r.duplicates;
    total.tooShort = (total.tooShort ?? 0) + (r.tooShort ?? 0);
    total.failures.push(...r.failures);
  }
  return total;
}

/**
 * The text of an import with a preview, kept between the preview and the confirmation (so the file is read only
 * once).
 */
let pendingImport: string | null = null;
/** Long tasks in progress, so a restart does not cut one of them without asking. */
const running = { analysis: 0, files: 0 };
function longTask<A extends unknown[], R>(kind: keyof typeof running, channel: string, listener: (e: IpcMainInvokeEvent, ...args: A) => R): void {
  ipcMain.handle(channel, async (e, ...args) => {
    running[kind]++;
    try {
      return await listener(e, ...(args as A));
    } finally {
      running[kind]--;
    }
  });
}
/** Files with up to this many games go straight in: a screen of choices is not worth it for a few games. */
const GAMES_WITHOUT_PREVIEW = 30;

async function prepareImport(arquivos: string[]): Promise<PreviewResponse> {
  const text = arquivos.map(readText).join('\n\n');
  const registros = library.preview(text);
  if (registros.length <= GAMES_WITHOUT_PREVIEW) return { result: await sumAsync(arquivos) };
  pendingImport = text;
  return { preview: { records: registros, minMoves: config.get().minMovesImport } };
}

/** The filter comes from the UI: check its shape before using it. */
function validFilter(f: unknown): PreviewFilter {
  const o = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>;
  const mes = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v) ? v : undefined);
  return {
    timeControls: Array.isArray(o['timeControls']) ? o['timeControls'].filter((c): c is string => typeof c === 'string') : undefined,
    minMoves: Math.max(0, Math.min(60, Math.floor(Number(o['minMoves']) || 0))),
    from: mes(o['from']),
    until: mes(o['until']),
  };
}

/** While the old library is being fixed (only once), the UI's requests wait: it never sees half-fixed ids. */
let idCorrection: Promise<void> = Promise.resolve();

function registerIpc(): void {
  const registrar = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = ((canal, ouvinte) => registrar(canal, async (evento, ...args) => {
    await idCorrection;
    return ouvinte(evento, ...args);
  })) as typeof ipcMain.handle;
  ipcMain.handle('listar', () => {
    const feitas = store.ids();
    return library.list().map((p) => {
      const a = annotationStore.get(p.id);
      return { ...p, analyzed: feitas.has(p.id), tags: a?.tags ?? [], hasNotes: Boolean(a?.notes.trim() || a?.ttt) };
    });
  });

  /**
   * Each of my games' record for the profile. It is kept on disk (perfil-cache.json) and in memory: only the game
   * whose key changed (analysis redone, clocks arrived, different names) is recomputed.
   */
  const arquivoCachePerfil = (): string | undefined => (smoke ? process.env['BLUNDERFIND_SMOKE_PROFILE_CACHE'] : join(registry.dir(), 'perfil-cache.json'));
  const cachePerfil = new Map<string, ProfileGame | null>();
  let cacheCarregado = false;
  /** Where the games of one profile are read from: the current one, or another one for the side-by-side column. */
  interface ProfileSource {
    library: Library;
    store: AnalysisStore;
    extras: ExtrasStore;
    nomes: string[];
    arquivo: string | undefined;
    cache: Map<string, ProfileGame | null>;
    onProgress?: (done: number, total: number) => void;
  }
  const computeProfile = (): Promise<ProfileGame[]> => {
    if (!cacheCarregado) {
      for (const [chave, registro] of readProfileCache(arquivoCachePerfil())) cachePerfil.set(chave, registro);
      cacheCarregado = true;
    }
    return computeProfileFrom({
      library,
      store,
      extras: extrasStore,
      nomes: currentNames(),
      arquivo: arquivoCachePerfil(),
      cache: cachePerfil,
      onProgress: (done, total) => savedWindow?.webContents.send('perfil:progresso', { done, total }),
    });
  };
  const computeOtherProfile = (id: string): Promise<ProfileGame[]> => {
    if (id === registry.state().current) return computeProfile();
    if (!registry.state().profiles.some((p) => p.id === id)) return Promise.resolve([]);
    const d = registry.dir(id);
    const arquivo = smoke ? undefined : join(d, 'perfil-cache.json');
    return computeProfileFrom({
      library: new Library(join(d, 'biblioteca.json')),
      store: new AnalysisStore(join(d, 'analises')),
      extras: new ExtrasStore(join(d, 'complementos.json')),
      nomes: id === MAIN_PROFILE ? config.get().myNames : registry.names(id),
      arquivo,
      cache: new Map(readProfileCache(arquivo)),
    });
  };
  const computeProfileFrom = async (fonte: ProfileSource): Promise<ProfileGame[]> => {
    const { library, store, extras: extrasStore, nomes, cache: cachePerfil } = fonte;
    const arquivoCachePerfil = (): string | undefined => fonte.arquivo;
    const lista: ProfileGame[] = [];
    const usadas = new Map<string, ProfileGame | null>();
    let i = 0;
    let novas = 0;
    const games = library.list().filter((p) => !p.example && !p.study);
    const total = games.length;
    // the key includes what changes the result (the analysis stamp, clocks arrived): only the game that changed is
    // recomputed
    const keyOf = (id: string): string => {
      const clocks = extrasStore.get(id)?.clocks;
      return `${id}|${store.stamp(id) ?? 'p'}|${clocks ? clocks.filter(Boolean).length : '-'}|${nomes.join(',')}`;
    };
    // many games to compute: one helper per core does it first, and the loop below finds them ready
    const pending = games.map((p) => ({ p, key: keyOf(p.id) })).filter((x) => cachePerfil.get(x.key) === undefined);
    if (pending.length >= WORTH_SHARING) {
      let ready = total - pending.length;
      await shareRecords(
        pending.map(({ p, key }) => () => {
          const full = library.get(p.id);
          if (!full) return undefined;
          return { key, id: p.id, pgn: full.pgn, white: p.white, black: p.black, origin: p.origin, fromFen: Boolean(p.fromFen), clocks: extrasStore.get(p.id)?.clocks, analysis: store.get(p.id) };
        }),
        nomes,
        (key, record) => {
          cachePerfil.set(key, record);
          novas++;
          if (novas % 200 === 0) writeProfileCache(arquivoCachePerfil(), cachePerfil);
          if (++ready % 10 === 0) fonte.onProgress?.(ready, total);
        },
      );
    }
    for (const p of library.list()) {
      if (p.example || p.study) continue; // the example games and the studies never enter the statistics
      const chave = keyOf(p.id);
      let registro = cachePerfil.get(chave);
      if (registro === undefined) {
        novas++;
        const full = library.get(p.id);
        registro = full
          ? profileRecord({ key: chave, id: p.id, pgn: full.pgn, white: p.white, black: p.black, origin: p.origin, fromFen: Boolean(p.fromFen), clocks: extrasStore.get(p.id)?.clocks, analysis: store.get(p.id) }, nomes)
          : null;
        cachePerfil.set(chave, registro);
        // on a long first run, save little by little: if the program closes in the middle, what was already computed
        // is not lost
        if (novas % 200 === 0) writeProfileCache(arquivoCachePerfil(), cachePerfil);
        if (novas % 10 === 0) fonte.onProgress?.(i, total);
      }
      usadas.set(chave, registro);
      if (registro) lista.push(registro);
      if (++i % 4 === 0) await new Promise<void>((ok) => setImmediate(ok)); // lets the window breathe (a new game takes ~0.1 s)
    }
    // what was not used (deleted games, old analyses) goes away, so the file does not grow forever
    if (novas > 0 || usadas.size !== cachePerfil.size) {
      cachePerfil.clear();
      for (const [chave, registro] of usadas) cachePerfil.set(chave, registro);
      writeProfileCache(arquivoCachePerfil(), cachePerfil);
    }
    return lista;
  };
  // one calculation at a time: a second request waits and then finds almost everything in the cache
  let profileQueue: Promise<unknown> = Promise.resolve();
  ipcMain.handle('perfil:comparar', (_e, id: unknown) => {
    const result = profileQueue.then(() => computeOtherProfile(String(id)));
    profileQueue = result.catch(() => undefined);
    return result;
  });
  ipcMain.handle('perfil:partidas', () => {
    const result = profileQueue.then(computeProfile);
    profileQueue = result.catch(() => undefined);
    return result;
  });
  // "errors you could have seen": what Maia answered is kept beside the profile, so asking again is immediate
  let seeableRunning: Promise<{ level: number; errors: SeeableError[] } | null> | undefined;
  ipcMain.handle('vistos:procurar', (_e, games: SeeableGame[], rating: number) => {
    seeableRunning ??= (async () => {
      const maia = closestMaia(catalog.state().engines, Number(rating) || 1100);
      if (!maia) return null;
      const file = smoke ? undefined : join(registry.dir(), 'vistos-cache.json');
      let saved: [string, SeeableError[]][] = [];
      try {
        if (file && existsSync(file)) saved = JSON.parse(readFileSync(file, 'utf8')) as [string, SeeableError[]][];
      } catch {
        // a damaged cache is only computed again
      }
      const cache = new Map(saved);
      const load = (id: string) => {
        const stamp = store.stamp(id);
        if (stamp === undefined) return undefined;
        return {
          key: `${id}|${stamp}|${maia.level}`,
          detail: () => {
            const partida = library.get(id);
            const analise = store.get(id);
            if (!partida || !analise) throw new Error(`game ${id} is no longer there`);
            return applyAnalysis(detailGame(partida.pgn, extrasStore.get(id)), analise);
          },
        };
      };
      const list = (Array.isArray(games) ? games : []).map((g) => ({ id: String(g.id), side: g.side === 'black' ? ('black' as const) : ('white' as const) }));
      try {
        const errors = await searchSeeable(maia.engine, list, load, cache, (done, total) => savedWindow?.webContents.send('vistos:progresso', { done, total }));
        return { level: maia.level, errors };
      } finally {
        if (file) writeFileSync(file, JSON.stringify([...cache]));
      }
    })().finally(() => (seeableRunning = undefined));
    return seeableRunning;
  });
  // what was already found, without running Maia (for the "challenge of the day"); only entries of games not re-analyzed since
  ipcMain.handle('vistos:guardados', (): SeeableError[] => {
    const file = smoke ? undefined : join(registry.dir(), 'vistos-cache.json');
    try {
      if (!file || !existsSync(file)) return [];
      const saved = JSON.parse(readFileSync(file, 'utf8')) as [string, SeeableError[]][];
      const seen = new Map<string, SeeableError>();
      for (const [key, errors] of saved) {
        const [id, stamp] = key.split('|');
        if (!id || String(store.stamp(id)) !== stamp) continue;
        for (const e of errors) seen.set(`${e.id}|${e.ply}`, e);
      }
      return [...seen.values()];
    } catch {
      return [];
    }
  });
  // About: the version, and a check for a newer one ONLY when the user clicks. The address is fixed (LINKS.api), nothing
  // is sent (no data, no cookies), the answer is only read, and nothing is downloaded or run. In the automatic test
  // there is no network.
  ipcMain.handle('sobre:versao', (): string => app.getVersion());
  ipcMain.handle('sobre:procurar', async (): Promise<UpdateResult> => {
    if (smoke) return { status: 'error' };
    try {
      const res = await net.fetch(LINKS.api, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'BlunderFind' },
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return { status: 'error' };
      return readLatest(await res.text(), app.getVersion());
    } catch {
      return { status: 'error' };
    }
  });
  ipcMain.handle('sobre:abrir', async (_e, key: unknown): Promise<string> => {
    if (!isLinkKey(key)) return 'invalid';
    if (smoke) return '';
    try {
      await shell.openExternal(LINKS[key]);
      return '';
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  });
  ipcMain.handle('manual:usuario', async (): Promise<string> => {
    const idioma = resolveLanguage(config.get().language, app.getLocale());
    const nomes = ['Manual-BlunderFind-pt-BR.pdf', 'BlunderFind-User-Manual-en.pdf'];
    if (idioma !== 'pt') nomes.reverse();
    const file = nomes.map((n) => join(__dirname, n)).find((a) => existsSync(a));
    if (!file) return translatableError('err.manual_missing').message;
    if (smoke) return '';
    return shell.openPath(file); // empty text = it worked
  });
  ipcMain.handle('manual:abrir', async (): Promise<string> => {
    // the guide in the chosen language (or the system's, in automatic mode); if it is missing, the other one
    const idioma = resolveLanguage(config.get().language, app.getLocale());
    const file = [join(__dirname, `manual.${idioma}.html`), join(__dirname, 'manual.en.html'), join(__dirname, 'manual.pt.html')].find((a) => existsSync(a)) ?? '';
    if (!file) return translatableError('err.manual_missing').message;
    if (smoke) return ''; // in the automatic test it does not open the browser
    return shell.openPath(file); // texto vazio = deu certo
  });
  // the memory is released, but the disk stays valid: the key already changes by itself when a game's analysis
  // changes
  const soltarPerfil = (): void => {
    cachePerfil.clear();
    cacheCarregado = false;
  };
  ipcMain.on('perfil:invalidar', soltarPerfil);
  clearProfile = soltarPerfil;

  ipcMain.handle('anotacoes:etiquetas', () => annotationStore.tags());
  // the second step of "what would I play?": searched on the spot, because the saved analysis keeps only one move
  ipcMain.handle('sequencia:continuar', (_e, fen: string, uci: string) => {
    const motor = analysisEngine();
    const c = config.get();
    return continueLine(motor, String(fen), String(uci), { limit: analysisLimit(motor.family, c), multipv: Math.max(3, c.multipv) });
  });
  ipcMain.handle('sequencia:linha', (_e, fen: string, uci: string) => {
    const motor = analysisEngine();
    const c = config.get();
    return engineLine(motor, String(fen), String(uci), { limit: analysisLimit(motor.family, c), multipv: 1 });
  });
  ipcMain.handle('anotacoes:salvar', (_e, id: string, parcial: Partial<Annotation>) => {
    if (!library.get(String(id))) throw translatableError('err.game_not_found');
    return annotationStore.save(String(id), parcial ?? {});
  });

  longTask('files', 'chesslog:importar', async (): Promise<ChessLogResult | null> => {
    // in the automatic test the file comes from a variable (the Windows picker cannot be clicked by script)
    let file = smoke ? process.env['BLUNDERFIND_SMOKE_CHESSLOG'] : undefined;
    if (!file) {
      const r = await dialog.showOpenDialog(savedWindow!, {
        title: tm('dlg.chesslog_title'),
        properties: ['openFile'],
        filters: [{ name: tm('dlg.chesslog_filter'), extensions: ['json'] }, { name: tm('dlg.all_files'), extensions: ['*'] }],
      });
      if (r.canceled) return null;
      file = r.filePaths[0];
    }
    if (!file) return null;
    return importChessLog(readFileSync(file, 'utf8'), library, annotationStore, config);
  });

  longTask('files', 'portabilidade:exportar', async (_e, args: { screenPrefs?: Record<string, string>; title?: string; filter?: string }): Promise<ExportResult | null> => {
    // in the automatic test the destination comes from a variable (the system picker cannot be clicked by script)
    let destino = smoke ? process.env['BLUNDERFIND_SMOKE_BACKUP_OUT'] : undefined;
    if (!destino) {
      const r = await dialog.showSaveDialog(savedWindow!, {
        title: String(args?.title ?? ''),
        defaultPath: `blunderfind-${new Date().toISOString().slice(0, 10)}.blunderfind`,
        filters: [{ name: String(args?.filter ?? 'BlunderFind'), extensions: ['blunderfind'] }],
      });
      if (r.canceled || !r.filePath) return null;
      destino = r.filePath;
    }
    // the names that go are those of the profile being saved, not the main one's
    const pacote = createBundle(library, annotationStore, store, { ...config.get(), myNames: currentNames() }, clearScreenPrefs(args?.screenPrefs), extrasStore);
    const bytes = serialize(pacote);
    writeFileSync(destino, bytes);
    return { games: pacote.pgns.length, withAnnotations: Object.keys(pacote.annotations).length, analyses: Object.keys(pacote.analyses).length, bytes: bytes.length };
  });
  longTask('files', 'relatorio:pdf', async (e, args: { title?: string; filter?: string; complete?: boolean }): Promise<{ bytes: number } | null> => {
    // in the automatic test the destination comes from a variable (the system picker cannot be clicked by script)
    let destino = smoke ? process.env['BLUNDERFIND_SMOKE_PDF_OUT'] : undefined;
    if (!destino) {
      const r = await dialog.showSaveDialog(savedWindow!, {
        title: String(args?.title ?? ''),
        defaultPath: `blunderfind-relatorio-${args?.complete ? 'completo-' : ''}${new Date().toISOString().slice(0, 10)}.pdf`,
        filters: [{ name: String(args?.filter ?? 'PDF'), extensions: ['pdf'] }],
      });
      if (r.canceled || !r.filePath) return null;
      destino = r.filePath;
    }
    const bytes = await e.sender.printToPDF({ printBackground: true, pageSize: 'A4' });
    writeFileSync(destino, bytes);
    return { bytes: bytes.length };
  });
  longTask('files', 'portabilidade:restaurar', async (_e, args: { title?: string; filter?: string }): Promise<RestoreResult | { error: 'invalid' } | null> => {
    let origem = smoke ? process.env['BLUNDERFIND_SMOKE_BACKUP_IN'] : undefined;
    if (!origem) {
      const r = await dialog.showOpenDialog(savedWindow!, {
        title: String(args?.title ?? ''),
        properties: ['openFile'],
        filters: [{ name: String(args?.filter ?? 'BlunderFind'), extensions: ['blunderfind'] }, { name: '*', extensions: ['*'] }],
      });
      if (r.canceled || !r.filePaths[0]) return null;
      origem = r.filePaths[0];
    }
    let pacote;
    try {
      pacote = readBundle(readFileSync(origem));
    } catch (e) {
      if (e instanceof InvalidBundle) return { error: 'invalid' };
      throw e;
    }
    const resultado = await applyBundle(pacote, library, annotationStore, store, config, extrasStore, (done, de) => {
      savedWindow?.webContents.send('importar:progresso', { file: 1, files: 1, done: done, total: de });
    }, registry.state().current === MAIN_PROFILE ? {} : { profileNames: (names) => void registry.setNames(registry.state().current, [...registry.names(registry.state().current), ...names]) });
    clearProfile();
    return resultado;
  });

  longTask('files', 'complementos:relogios', async (_e, args: { title?: string; filter?: string }): Promise<ClocksResult | null> => {
    // in the automatic test the file comes from a variable (the system picker cannot be clicked by script)
    let file = smoke ? process.env['BLUNDERFIND_SMOKE_CLOCKS'] : undefined;
    if (!file) {
      const r = await dialog.showOpenDialog(savedWindow!, {
        title: String(args?.title ?? ''),
        properties: ['openFile'],
        filters: [{ name: String(args?.filter ?? 'PGN'), extensions: ['pgn', 'txt'] }, { name: tm('dlg.all_files'), extensions: ['*'] }],
      });
      if (r.canceled || !r.filePaths[0]) return null;
      file = r.filePaths[0];
    }
    // only the games the file touches are changed: nothing is re-analyzed and the profile recomputes only what
    // changed
    return importClocks(readFileSync(file, 'utf8'), library, extrasStore);
  });

  ipcMain.handle('partida:estudo', (_e, id: string, on: boolean) => {
    const ok = library.setStudy(String(id), on === true);
    if (ok) clearProfile();
    return ok;
  });

  ipcMain.handle('partida:excluir', (_e, id: string) => {
    const ok = library.remove(String(id));
    if (ok) clearProfile();
    return ok;
  });

  /** Changes the header values of a game; the analysis, notes and clocks follow the game to its new id. Returns the new id. */
  ipcMain.handle('partida:editar', (_e, id: string, edits: Record<string, string>): string => {
    const limpo: Record<string, string> = {};
    for (const k of ['White', 'Black', 'Event', 'Date', 'Result', 'Site', 'Round']) {
      const v = edits?.[k];
      if (typeof v === 'string') limpo[k] = v.replace(/[\r\n]+/g, ' ').trim();
    }
    const { oldId, newId } = library.edit(String(id), limpo);
    if (oldId !== newId) {
      const mudou = new Map([[oldId, newId]]);
      store.rename(mudou);
      annotationStore.renameIds(mudou);
      extrasStore.renameIds(mudou);
    }
    clearProfile();
    return newId;
  });

  /** Saves one game as a PGN with my notes written in it, to send to someone. Returns the file, or null if canceled. */
  ipcMain.handle('partida:exportar', async (_e, id: string): Promise<string | null> => {
    const partida = library.get(String(id));
    if (!partida) throw translatableError('err.game_not_found_lib');
    const nomes = currentNames();
    const autor = nomes.find((n) => [partida.white, partida.black].some((p) => p.toLowerCase() === n.toLowerCase())) ?? nomes[0] ?? '?';
    const a = annotationStore.get(partida.id);
    const notas = Object.entries(a?.comments ?? {}).map(([ply, text]) => ({ ply: Number(ply), author: autor, text }));
    if (a?.notes.trim()) notas.push({ ply: 0, author: autor, text: a.notes });
    const sugerido = `${partida.white}-${partida.black}-${partida.date}.pgn`.replace(/[\\/:*?"<>|]+/g, '_');
    const r = await dialog.showSaveDialog(savedWindow!, { title: tm('dlg.export_game'), defaultPath: sugerido, filters: [{ name: tm('dlg.pgn'), extensions: ['pgn'] }] });
    if (r.canceled || !r.filePath) return null;
    writeFileSync(r.filePath, addNotes(partida.pgn, notas), 'utf8');
    return r.filePath;
  });

  /** Every game of mine in one PGN, for other chess programs. Studies and private notes stay out. */
  longTask('files', 'partidas:exportar-pgn', async (): Promise<{ games: number; file: string } | null> => {
    const games = library.allGames().filter((g) => !g.study);
    const suggested = `blunderfind-${new Date().toISOString().slice(0, 10)}.pgn`;
    const r = await dialog.showSaveDialog(savedWindow!, { title: tm('dlg.export_all'), defaultPath: suggested, filters: [{ name: tm('dlg.pgn'), extensions: ['pgn'] }] });
    if (r.canceled || !r.filePath) return null;
    writeFileSync(r.filePath, games.map((g) => g.pgn.trim()).join('\n\n') + '\n', 'utf8');
    return { games: games.length, file: r.filePath };
  });

  ipcMain.handle('detalhe', (_e, id: string) => {
    const partida = library.get(String(id));
    if (!partida) throw translatableError('err.game_not_found_lib');
    const detail = detailGame(partida.pgn, extrasStore.get(partida.id));
    const analise = store.get(partida.id);
    const completo = analise ? applyAnalysis(detail, analise) : detail;
    return { ...completo, annotation: annotationStore.get(partida.id) };
  });

  ipcMain.handle('jogo:iniciar', async (_e, opcoes: { engineId: string; elo?: number }) => {
    await sessao?.finish();
    sessao = undefined;
    const cfg = catalog.get(String(opcoes?.engineId));
    if (!cfg) throw translatableError('err.engine_not_found');
    sessao = await GameSession.open(cfg, opcoes.elo ? Number(opcoes.elo) : undefined);
    return { name: cfg.name, family: cfg.family };
  });
  ipcMain.handle('jogo:lance-motor', async (_e, entrada: { moves: string[]; initialFen?: string }) => {
    if (!sessao) throw translatableError('err.no_game_running');
    const fen = entrada?.initialFen ? String(entrada.initialFen) : undefined;
    return sessao.chooseMove((entrada?.moves ?? []).map(String), fen);
  });
  ipcMain.handle('jogo:encerrar', async () => {
    await sessao?.finish();
    sessao = undefined;
  });
  ipcMain.handle('jogo:salvar', (_e, entrada: { pgn: string; analyze: boolean }) => {
    const pgn = String(entrada?.pgn ?? '');
    const partida = readGame(pgn); // validates before saving
    library.importText(pgn);
    if (entrada.analyze) queue.add([partida.id]);
    return { id: partida.id };
  });

  // "my names" belong to the profile; every other setting is shared by all of them
  const withNames = (c: Config): Config => ({ ...c, myNames: currentNames() });
  ipcMain.handle('config:obter', () => withNames(config.get()));
  ipcMain.handle('config:salvar', (_e, parcial: ConfigEntry) => {
    const p: ConfigEntry = { ...(parcial ?? {}) };
    const atual = registry.state().current;
    if (atual !== MAIN_PROFILE && 'myNames' in p) {
      registry.setNames(atual, Array.isArray(p.myNames) ? p.myNames.map(String) : []);
      delete p.myNames;
    }
    return withNames(config.save(p));
  });

  const profilesView = (): ProfilesView => {
    const s = registry.state();
    return {
      current: s.current,
      profiles: s.profiles.map((p) => ({ ...p, games: p.id === s.current ? library.size : new Library(join(registry.dir(p.id), 'biblioteca.json')).size })),
    };
  };
  /** Runs a change of profile; it is refused while analyses are running (they belong to the profile being left). */
  const switchProfile = (mudar: () => void): ProfilesView => {
    if (queue.state().active) throw translatableError('err.profile_busy');
    mudar();
    bindProfile();
    clearProfile();
    return profilesView();
  };
  ipcMain.handle('perfis:estado', () => profilesView());
  ipcMain.handle('perfis:criar', (_e, nome: string) => switchProfile(() => void registry.create(String(nome ?? ''))));
  ipcMain.handle('perfis:trocar', (_e, id: string) => switchProfile(() => registry.setCurrent(String(id))));
  ipcMain.handle('perfis:renomear', (_e, id: string, nome: string) => {
    registry.rename(String(id), String(nome ?? ''));
    return profilesView();
  });
  ipcMain.handle('perfis:apagar', (_e, id: string) => {
    if (String(id) === registry.state().current) return switchProfile(() => registry.delete(String(id)));
    registry.delete(String(id));
    return profilesView();
  });

  ipcMain.handle('analise:iniciar', (_e, ids: string[]) => {
    queue.add((Array.isArray(ids) ? ids : []).map(String));
    return queue.state();
  });
  ipcMain.handle('analise:cancelar', () => queue.cancel());
  // deeper reading of the critical moves of one analyzed game (one at a time, and never together with the queue)
  let deepRunning = false;
  let deepCancelled = false;
  longTask('analysis', 'analise:aprofundar', async (_e, id: string, depth: number) => {
    if (deepRunning || queue.state().active) throw translatableError('err.deep_busy');
    const partida = library.get(String(id));
    const analise = store.get(String(id));
    if (!partida || !analise) throw translatableError('err.deep_needs_analysis');
    const motor = analysisEngine();
    const c = config.get();
    const profundidade = Math.min(30, Math.max(16, Math.round(Number(depth) || 22)));
    const d = applyAnalysis(detailGame(partida.pgn), analise);
    // one game at a time: the engine can use every thread
    const opcoes = motor.family === 'lc0' || motor.family === 'maia' ? undefined : { Threads: String(cpus().length) };
    deepRunning = true;
    deepCancelled = false;
    try {
      const novo = await deepenCritical(
        motor,
        d,
        analise,
        { depth: profundidade, multipv: c.multipv, options: opcoes },
        (done, total) => savedWindow?.webContents.send('analise:profundo', { done, total }),
        () => deepCancelled,
        (parcial) => store.save(String(id), parcial), // what is already done is kept if the user cancels
      );
      store.save(String(id), novo);
      return Object.keys(novo.deep ?? {}).length;
    } catch (e) {
      if (e instanceof Error && e.message === 'cancelado') return Object.keys(store.get(String(id))?.deep ?? {}).length;
      throw e;
    } finally {
      deepRunning = false;
      clearProfile(); // the summary of this game may change
      savedWindow?.webContents.send('analise:concluida', String(id));
    }
  });
  ipcMain.handle('analise:cancelar-profundo', () => {
    deepCancelled = true;
  });
  ipcMain.handle('analise:estado', () => queue.state());

  longTask('files', 'importar-texto', async (_e, texto: string, asStudy: unknown) => {
    // a text copied from an e-mail or a page is rarely a clean PGN: when it does not read as is, it is cleaned first
    let text = String(texto);
    let warnings: string[] = [];
    if (readGames(text).games.length === 0) {
      const limpos = splitPgn(text).map(cleanPastedPgn).filter((c): c is NonNullable<typeof c> => c !== undefined);
      if (limpos.length > 0) {
        text = limpos.map((c) => c.pgn).join('\n\n');
        warnings = limpos.flatMap((c) => c.warnings);
      }
    }
    const r = await library.importTextAsync(text, { asStudy: asStudy === true, minMoves: warnings.length || text !== String(texto) ? 0 : config.get().minMovesImport }, (done, de) => {
      savedWindow?.webContents.send('importar:progresso', { file: 1, files: 1, done: done, total: de });
    });
    return warnings.length ? { ...r, warnings } : r;
  });

  longTask('files', 'importar-arquivos', async () => {
    const r = await dialog.showOpenDialog(savedWindow!, {
      title: tm('dlg.import_games'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: tm('dlg.pgn'), extensions: ['pgn', 'txt'] }, { name: tm('dlg.all_files'), extensions: ['*'] }],
    });
    return r.canceled ? null : sumAsync(r.filePaths);
  });

  longTask('files', 'importar:preparar', async (_e, origem: 'arquivos' | 'pasta'): Promise<PreviewResponse | null> => {
    pendingImport = null;
    if (origem === 'pasta') {
      const r = await dialog.showOpenDialog(savedWindow!, { title: tm('dlg.import_folder'), properties: ['openDirectory'] });
      if (r.canceled || !r.filePaths[0]) return null;
      return prepareImport(findPgns(r.filePaths[0]));
    }
    const r = await dialog.showOpenDialog(savedWindow!, {
      title: tm('dlg.import_games'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: tm('dlg.pgn'), extensions: ['pgn', 'txt'] }, { name: tm('dlg.all_files'), extensions: ['*'] }],
    });
    return r.canceled ? null : prepareImport(r.filePaths);
  });

  longTask('files', 'importar:confirmar', async (_e, filtro: unknown, asStudy: unknown): Promise<ImportResult> => {
    const text = pendingImport;
    pendingImport = null;
    if (text === null) return { read: 0, added: 0, duplicates: 0, failures: [] };
    return library.importTextAsync(text, { filter: validFilter(filtro), asStudy: asStudy === true }, (done, de) => {
      savedWindow?.webContents.send('importar:progresso', { file: 1, files: 1, done: done, total: de });
    });
  });

  longTask('files', 'exemplos:carregar', async (): Promise<ExamplesResult> => {
    const file = join(__dirname, 'exemplos.blunderfind');
    if (!existsSync(file)) return { error: 'missing' };
    const r = await applyBundle(readBundle(readFileSync(file)), library, annotationStore, store, config, extrasStore, undefined, { settings: false });
    clearProfile();
    return { added: r.added, duplicates: r.duplicates };
  });

  ipcMain.handle('importar:cancelar', () => {
    pendingImport = null;
  });

  longTask('files', 'importar-pasta', async () => {
    const r = await dialog.showOpenDialog(savedWindow!, {
      title: tm('dlg.import_folder'),
      properties: ['openDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return sumAsync(findPgns(r.filePaths[0]));
  });

  ipcMain.handle('motores:listar', () => catalog.state());

  ipcMain.handle('motores:escolher-pasta', async (): Promise<SearchResult | null> => {
    const r = await dialog.showOpenDialog(savedWindow!, {
      title: tm('dlg.engines_folder'),
      properties: ['openDirectory'],
      defaultPath: catalog.state().folder,
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const busca = await discover(r.filePaths[0]);
    catalog.setFolder(r.filePaths[0], busca.engines);
    return busca;
  });

  ipcMain.handle('motores:procurar-de-novo', async (): Promise<SearchResult | null> => {
    const pasta = catalog.state().folder;
    if (!pasta) return null;
    const busca = await discover(pasta);
    catalog.setFolder(pasta, busca.engines);
    return busca;
  });

  ipcMain.handle('motores:adicionar', async (): Promise<SearchResult | null> => {
    const r = await dialog.showOpenDialog(savedWindow!, {
      title: tm('dlg.add_engine'),
      properties: ['openFile'],
      // on Windows the program is an .exe; on Linux and macOS there is no extension, so only the all-files filter
      filters: process.platform === 'win32' ? [{ name: tm('dlg.executable'), extensions: ['exe'] }, { name: tm('dlg.all_files'), extensions: ['*'] }] : [{ name: tm('dlg.all_files'), extensions: ['*'] }],
    });
    const file = r.filePaths[0];
    if (r.canceled || !file) return null;
    const finding = await inspectExe(file, dirname(file));
    if ('error' in finding) return { engines: [], ignored: [{ path: file, reason: finding.error }] };
    catalog.add(finding.engines);
    return { engines: finding.engines, ignored: [] };
  });

  ipcMain.handle('motores:testar', async (_e, id: string) => {
    const cfg = catalog.get(String(id));
    return cfg ? testEngine(cfg) : { ok: false as const, error: translatableError('err.engine_not_found').message };
  });

  ipcMain.handle('motores:remover', (_e, id: string) => catalog.remove(String(id)));
}

/** Engine used for the analysis: the one chosen in Settings or, if none, the first Stockfish (or similar). */
function analysisEngine(): EngineConfig {
  const escolhido = config.get().analysisEngineId;
  const all = catalog.state().engines;
  const m =
    (escolhido ? catalog.get(escolhido) : undefined) ??
    all.find((x) => x.family === 'stockfish') ??
    all.find((x) => x.family === 'patricia' || x.family === 'uci');
  if (!m) throw translatableError('err.no_analysis_engine');
  return m;
}

/** The files of the current profile (the main one is the data folder itself, where the app always kept them). */
function bindProfile(): void {
  const d = registry.dir();
  library = new Library(smoke ? process.env['BLUNDERFIND_SMOKE_LIBRARY'] : join(d, 'biblioteca.json'));
  store = new AnalysisStore(smoke ? process.env['BLUNDERFIND_SMOKE_ANALYSES'] : join(d, 'analises'));
  annotationStore = new AnnotationStore(smoke ? process.env['BLUNDERFIND_SMOKE_ANNOTATIONS'] : join(d, 'anotacoes.json'));
  extrasStore = new ExtrasStore(smoke ? process.env['BLUNDERFIND_SMOKE_EXTRAS'] : join(d, 'complementos.json'));
  library.onNotes = keepSharedNotes;
}

/** Notes that came inside an imported PGN: mine go back to my notes, other people's are kept beside them. */
function keepSharedNotes(id: string, notes: SharedNote[]): void {
  const meus = new Set(currentNames().map((n) => n.toLowerCase()));
  const atual = annotationStore.get(id);
  const comments = { ...atual?.comments };
  const friendNotes = { ...atual?.friendNotes };
  let geral = atual?.notes ?? '';
  for (const n of notes) {
    const chave = String(n.ply);
    if (meus.has(n.author.toLowerCase())) {
      if (n.ply === 0) geral = geral || n.text;
      else comments[chave] = comments[chave] || n.text;
    } else {
      const linha = `${n.author}: ${n.text}`;
      const linhas = friendNotes[chave]?.split('\n') ?? [];
      if (!linhas.includes(linha)) friendNotes[chave] = [...linhas, linha].join('\n');
    }
  }
  annotationStore.save(id, { notes: geral, comments, friendNotes });
}

/** "My names" of the current profile: the main one keeps them in the settings, the others in their own folder. */
function currentNames(): string[] {
  const atual = registry.state().current;
  return atual === MAIN_PROFILE ? config.get().myNames : registry.names(atual);
}

function createQueue(): AnalysisQueue {
  return new AnalysisQueue(
    async (id, progresso, cancelado) => {
      const partida = library.get(id);
      if (!partida) throw translatableError('err.game_not_found_lib');
      const motor = analysisEngine();
      const c = config.get();
      // with several games together, each classical engine uses few threads (Lc0 and Maia stay as they are)
      const threads = threadsPerAnalysis(parallelAnalyses(c, cpus().length), cpus().length);
      const opcoes = motor.family === 'lc0' || motor.family === 'maia' ? undefined : { Threads: String(threads) };
      const analise = await analyzeGame(
        motor,
        detailGame(partida.pgn),
        { limit: analysisLimit(motor.family, c), multipv: c.multipv, options: opcoes },
        progresso,
        cancelado,
      );
      store.save(id, analise);
      clearProfile(); // this game's summary changed (it is now the full one)
      savedWindow?.webContents.send('analise:concluida', id);
    },
    (estado) => savedWindow?.webContents.send('analise:estado', estado),
    () => parallelAnalyses(config.get(), cpus().length),
  );
}

const windowFile = () => join(app.getPath('userData'), 'janela.json');

function readSavedWindow(): unknown {
  try {
    return fromLegacy(JSON.parse(readFileSync(windowFile(), 'utf8')));
  } catch {
    return undefined; // first time or corrupted file: use the default size
  }
}

/**
 * Saves size, position and whether it was maximized (with a small delay, so it does not save at every dragged pixel).
 */
function saveWindow(win: BrowserWindow): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Only what the user changes AFTER the window settles counts. The adjustments the app itself makes on opening (with
  // fractional screen scaling Windows gets a few pixels wrong) must not be saved again, or the error adds up at every
  // opening.
  let ativo = false;
  let modificada = false;
  win.once('show', () => setTimeout(() => (ativo = true), 1500));
  const write = () => {
    if (win.isDestroyed() || win.isMinimized()) return;
    try {
      const maximized = win.isMaximized();
      // saves the size of the content area (without borders): with fractional screen scaling (125%), saving the size
      // of the whole window made it grow a few pixels at every opening
      const anterior = (readSavedWindow() ?? {}) as Record<string, unknown>;
      const zoom = win.webContents.getZoomFactor();
      const dados = maximized
        ? { ...anterior, maximized: maximized, zoom } // maximized: keeps the last normal size
        : { x: win.getPosition()[0], y: win.getPosition()[1], width: win.getContentSize()[0], height: win.getContentSize()[1], maximized: maximized, zoom };
      writeFileSync(windowFile(), JSON.stringify(dados), 'utf8');
    } catch {
      // no permission to write: the window just will not be remembered
    }
  };
  const schedule = () => {
    if (!ativo) return;
    modificada = true;
    clearTimeout(timer);
    timer = setTimeout(write, 400);
  };
  win.on('resize', schedule);
  win.on('move', schedule);
  win.on('maximize', schedule);
  win.on('unmaximize', schedule);
  win.on('close', () => {
    if (modificada) write();
  });
}

/** Changes the interface zoom and remembers it (without touching the rest of what is stored about the window). */
function changeZoom(win: BrowserWindow, acao: 'mais' | 'menos' | 'zero'): void {
  const zoom = nextZoom(win.webContents.getZoomFactor(), acao);
  win.webContents.setZoomFactor(zoom);
  if (smoke) return;
  try {
    const current = (readSavedWindow() ?? {}) as Record<string, unknown>;
    writeFileSync(windowFile(), JSON.stringify({ ...current, zoom }), 'utf8');
  } catch {
    // no permission to write: the zoom only lasts for this session
  }
}

/** Ctrl + / Ctrl - / Ctrl 0 (the default menu bar, which had these shortcuts, was removed). */
function zoomShortcuts(win: BrowserWindow): void {
  win.webContents.on('before-input-event', (evento, entrada) => {
    if (entrada.type !== 'keyDown' || !entrada.control || entrada.alt) return;
    const k = entrada.key;
    const acao = k === '+' || k === '=' || k === 'Add' ? 'mais' : k === '-' || k === '_' || k === 'Subtract' ? 'menos' : k === '0' ? 'zero' : undefined;
    if (!acao) return;
    evento.preventDefault();
    changeZoom(win, acao);
  });
  ipcMain.on('janela:zoom', (_e, delta: number) => changeZoom(win, delta > 0 ? 'mais' : 'menos'));
  if (!smoke) {
    const zoom = normalizeZoom(((readSavedWindow() ?? {}) as Record<string, unknown>)['zoom']);
    win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(zoom));
  }
}

/**
 * With fractional screen scaling (e.g. 125%), Windows creates the window a few pixels larger than requested and,
 * saving that size again, it grew at every opening. Here the content area's size is corrected until it matches
 * exactly what was saved.
 */
function adjustContent(win: BrowserWindow, largura: number, altura: number): void {
  for (let i = 0; i < 4; i++) {
    const [w = 0, h = 0] = win.getContentSize();
    if (w === largura && h === altura) return;
    win.setContentSize(largura + (largura - w), altura + (altura - h));
  }
}

function createWindow(): BrowserWindow {
  const salva = smoke
    ? DEFAULT_WINDOW
    : normalizeWindow(readSavedWindow(), screen.getAllDisplays().map((d) => d.workArea));
  const win = new BrowserWindow({
    width: salva.width,
    height: salva.height,
    x: salva.x,
    y: salva.y,
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    useContentSize: true,
    show: false, // only shown after it is adjusted to the saved size (see 'ready-to-show' below)
    title: 'BlunderFind',
    icon: join(__dirname, 'icone.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  if (!smoke) {
    saveWindow(win);
    win.once('ready-to-show', () => {
      if (salva.maximized) win.maximize();
      else adjustContent(win, salva.width, salva.height);
      win.show();
    });
  }
  zoomShortcuts(win);
  if (windowTest) void runWindowTest(win, windowTest);
  void win.loadFile(join(__dirname, 'renderer', 'index.html'));
  return win;
}

async function runWindowTest(win: BrowserWindow, saida: string): Promise<void> {
  // waits for the window to appear (already adjusted to the saved size) and settle
  await new Promise<void>((ok) => win.once('show', () => ok()));
  await new Promise((ok) => setTimeout(ok, 1800)); // gets past the period in which the app is still adjusting itself
  const definir = /^(\d+)x(\d+)$/.exec(process.env['BLUNDERFIND_TEST_SIZE'] ?? '');
  if (definir) {
    // phase 1: plays the part of the user dragging the window's edge
    win.setPosition(60, 50);
    win.setContentSize(Number(definir[1]), Number(definir[2]));
    await new Promise((ok) => setTimeout(ok, 1200)); // leaves time for the delayed save
  } else {
    const [x, y] = win.getPosition();
    const [width, height] = win.getContentSize();
    writeFileSync(saida, JSON.stringify({ x, y, width, height, maximized: win.isMaximized() }), 'utf8');
  }
  app.quit();
}

/** Automatic test: imports a PGN, opens the screen and checks what appeared. */
async function runSmoke(win: BrowserWindow): Promise<void> {
  const saida = process.env['BLUNDERFIND_SMOKE_OUT'] ?? 'smoke.json';
  const errors: string[] = [];
  win.webContents.on('console-message', (e) => {
    if (e.level === 'warning' || e.level === 'error') errors.push(e.message);
  });
  const pgn = process.env['BLUNDERFIND_SMOKE_PGN'];
  const result = pgn ? sum([pgn]) : null;
  const segundo = pgn ? sum([pgn]) : null; // reimportar: tudo deve virar duplicada
  await new Promise<void>((ok) => win.webContents.once('did-finish-load', () => ok()));
  await new Promise((ok) => setTimeout(ok, 800));
  const pastaMotores = process.env['BLUNDERFIND_SMOKE_ENGINES'];
  let engines: { findings: number; tests: string[]; screenNotice: string | null } | null = null;
  if (pastaMotores) {
    config.save({ myNames: ['Manoale62'], depth: 8, multipv: 3 });
    const busca = await discover(pastaMotores);
    catalog.setFolder(pastaMotores, busca.engines);
    const testes: string[] = [];
    for (const m of busca.engines.filter((x) => /stockfish|maia 1600/i.test(x.name))) {
      const t = await testEngine(m);
      testes.push(`${m.name}: ${t.ok ? `${t.san ?? t.best} (${t.ms} ms)` : t.error}`);
    }
    // presses the screen's "Search again" button and waits for the engines table to appear
    await win.webContents.executeJavaScript(`document.getElementById('btnBuscarMotores').click()`);
    for (let i = 0; i < 120; i++) {
      const n = await win.webContents.executeJavaScript(`document.querySelectorAll('#tabelaMotores tbody tr').length`);
      if (n > 0) break;
      await new Promise((ok) => setTimeout(ok, 500));
    }
    const avisoTela = await win.webContents.executeJavaScript(`document.getElementById('avisoMotores').textContent`);
    engines = { findings: busca.engines.length, tests: testes, screenNotice: avisoTela };
  }
  const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const js = <T>(codigo: string): Promise<T> => win.webContents.executeJavaScript(codigo) as Promise<T>;
  const foto = async (nome: string) => {
    await win.webContents.capturePage(); // the first capture of a hidden window comes out late; discard it
    await wait(400);
    const img = await win.webContents.capturePage();
    writeFileSync(join(dirname(saida), nome), img.toPNG());
  };

  // opens the game with the most moves and goes to the end
  await js(`(() => {
    const itens = [...document.querySelectorAll('#listaPartidas .item')];
    const i = itens.map((el) => Number(el.querySelector('.l2')?.textContent?.match(/(\\d+) (?:lances|moves)/)?.[1] ?? 0));
    itens[i.indexOf(Math.max(...i))]?.click();
  })()`);
  await wait(900);
  await js(`document.getElementById('btnInicio').click()`);
  await js(`document.getElementById('btnProximo').click()`);
  await js(`document.getElementById('btnProximo').click()`);
  await wait(500);
  const start = await js<unknown>(`({ pecas: document.querySelectorAll('cg-board piece').length })`);
  await js(`document.getElementById('btnFim').click()`);
  await wait(500);
  const partida = await js<unknown>(`({
    pecasNoFim: document.querySelectorAll('cg-board piece').length,
    lances: document.querySelectorAll('#lances button').length,
    graficoVisivel: !document.getElementById('graficoAval').hidden,
    barra: document.getElementById('barraBrancas').style.height,
    valor: document.getElementById('valorAval').textContent,
    jogadores: [...document.querySelectorAll('.jogador')].map((j) => j.textContent),
    comentario: document.getElementById('comentarioLance').textContent
  })`);
  await foto('tela-partida.png');

  // material (captured pieces and +N) at the end of the game and the board size control
  const material = await js<unknown>(`(() => {
    const barra = (id) => ({
      pecas: [...document.querySelectorAll('#' + id + ' .capt piece')].map((p) => p.className),
      vantagem: document.querySelector('#' + id + ' .vant').textContent
    });
    return { topo: barra('jogadorTopo'), base: barra('jogadorBase') };
  })()`);
  const largura = () => js<number>(`Math.round(document.getElementById('areaPartida').getBoundingClientRect().width)`);
  const larguraAntes = await largura();
  await js(`document.querySelector('#areaPartida button[data-escala="-1"]').click()`);
  await wait(250);
  const larguraDepois = await largura();
  await js(`document.querySelector('#areaPartida button[data-escala="1"]').click()`);
  await wait(250);
  const larguraVolta = await largura();
  const escala = { antes: larguraAntes, menos: larguraDepois, mais: larguraVolta };

  // interface zoom shortcuts (Ctrl + / Ctrl 0), with simulated keys
  const tecla = async (keyCode: string) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers: ['control'] });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers: ['control'] });
    await wait(200);
    return Math.round(win.webContents.getZoomFactor() * 100) / 100;
  };
  const zoom = { start: win.webContents.getZoomFactor(), maisUm: await tecla('='), maisDois: await tecla('='), menosUm: await tecla('-'), zero: await tecla('0') };

  // dark theme (auto -> light -> dark); at the end goes back to auto so as not to change the user's theme
  await js(`document.getElementById('btnTema').click(); document.getElementById('btnTema').click()`);
  await js(`document.getElementById('btnInicio').click(); for (let i = 0; i < 24; i++) document.getElementById('btnProximo').click()`);
  await wait(500);
  await foto('tela-partida-escuro.png');

  // brown board (green -> brown); then back to green (brown -> blue -> green)
  await js(`document.getElementById('btnTabuleiro').click()`);
  await wait(300);
  await foto('tela-partida-marrom.png');
  await js(`document.getElementById('btnTabuleiro').click(); document.getElementById('btnTabuleiro').click()`);

  await js(`document.querySelector('[data-view="motores"]').click()`);
  await wait(300);
  await foto('tela-engines-escuro.png');
  await js(`document.querySelector('[data-view="partidas"]').click(); document.getElementById('btnTema').click()`);

  // real analysis through the interface: the shortest game in which "Manoale62" plays Black (the board must flip)
  let analiseTela: unknown = null;
  let confirmacao: unknown = null;
  if (pastaMotores) {
    // types the name on the Settings page, as the user would
    await js(`document.querySelector('[data-view="ajustes"]').click()`);
    await wait(300);
    await js(`(() => { const i = document.getElementById('ajNomes'); i.value = 'Manoale62'; i.dispatchEvent(new Event('change')); })()`);
    await wait(400);
    await foto('tela-ajustes.png');
    await js(`document.querySelector('[data-view="partidas"]').click()`);

    // "Analyze pending": confirmation with estimated time, then "~N min left" in the strip, then Cancel
    confirmacao = await js<unknown>(`(async () => {
      let msg = '';
      window.confirm = (m) => { msg = m; return true; };
      document.getElementById('btnAprofundar').click(); // Lucas's games already have [%eval]: deepening is the optional one
      // deepening opens the choices screen before the confirmation: accept the default choices
      for (let i = 0; i < 50 && !document.getElementById('dlgPrevia').open; i++) await new Promise((r) => setTimeout(r, 100));
      document.getElementById('btnPreviaImportar').click();
      const t0 = Date.now();
      let texto = '';
      while (Date.now() - t0 < 90000) {
        texto = document.getElementById('textoAnalise').textContent;
        if (texto.includes('faltam')) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      const faixaVisivel = !document.getElementById('faixaAnalise').hidden;
      document.getElementById('btnCancelarAnalise').click();
      return { msg, texto, faixaVisivel };
    })()`);

    await js(`(() => {
      const itens = [...document.querySelectorAll('#listaPartidas .item')];
      const dePretas = itens.filter((el) => /– Manoale62/.test(el.querySelector('.nomes')?.textContent ?? ''));
      const n = (el) => Number(el.querySelector('.l2')?.textContent?.match(/(\\d+) (?:lances|moves)/)?.[1] ?? 999);
      dePretas.sort((a, b) => n(a) - n(b))[0]?.click();
    })()`);
    await wait(800);
    const orientation = await js<string>(`document.querySelector('.cg-wrap')?.className ?? ''`);
    await js(`document.getElementById('btnAnalisar').click()`);
    let rotulo = '';
    for (let i = 0; i < 480; i++) {
      rotulo = await js<string>(`document.getElementById('btnAnalisar').textContent`);
      if (rotulo === 'Reanalisar') break;
      await wait(500);
    }
    await wait(600);
    await js(`document.getElementById('btnFim').click()`);
    await wait(400);
    analiseTela = await js<unknown>(`({
      botao: document.getElementById('btnAnalisar').textContent,
      orientacaoPreta: ${JSON.stringify(orientation)}.includes('orientation-black'),
      fonte: document.getElementById('fonteAval').textContent,
      graficoVisivel: !document.getElementById('graficoAval').hidden,
      simbolos: [...document.querySelectorAll('#lances .q')].map((q) => q.textContent),
      valorFinal: document.getElementById('valorAval').textContent,
      comentario: document.getElementById('comentarioLance').textContent,
      etiquetaLista: document.querySelector('#listaPartidas .item.ativo .etq')?.textContent ?? null,
      abaResumoAtiva: document.getElementById('abaResumo').classList.contains('ativa'),
      resumo: document.getElementById('resumoPartida').innerText.slice(0, 1400)
    })`);
    await foto('tela-analise.png');
  }

  // "Play the best move and continue": from the analyzed bad move, plays the recommended one and Maia answers
  let aPartirDaqui: unknown = null;
  if (pastaMotores) {
    await js(`document.querySelector('[data-view="partidas"]').click()`);
    await wait(300);
    // opens the 1st marked move (with a ?!, ? or ?? symbol) of the analyzed game
    const move = await js<unknown>(`(() => {
      const b = [...document.querySelectorAll('#lances button')].find((x) => x.querySelector('.q'));
      if (!b) return null;
      b.click();
      const m = document.getElementById('btnJogarMelhor');
      return { lance: b.textContent, botao: m.hidden ? null : m.textContent, comentario: document.getElementById('comentarioLance').textContent };
    })()`);
    await js(`window.confirm = () => true; document.getElementById('btnJogarMelhor').click()`);
    await wait(900);
    const config = await js<unknown>(`({
      aba: !document.getElementById('viewJogar').hidden,
      posicao: document.getElementById('jgPosicao').hidden ? null : document.getElementById('jgPosicaoTexto').textContent,
      cor: document.getElementById('jgCor').value
    })`);
    await js(`(() => {
      const sel = document.getElementById('jgMotor');
      sel.value = [...sel.options].find((o) => o.textContent === 'Maia 1100').value;
      document.getElementById('jgTempo').value = 'sem';
      document.getElementById('jgAnalisar').checked = false;
    })()`);
    await js(`document.getElementById('jgComecar').click()`);
    for (let i = 0; i < 80; i++) {
      if ((await js<number>(`document.querySelectorAll('#lancesJogo button').length`)) >= 2) break;
      await wait(250);
    }
    await wait(500);
    const jogando = await js<unknown>(`({
      lances: [...document.querySelectorAll('#lancesJogo button')].map((b) => b.textContent),
      numeros: [...document.querySelectorAll('#lancesJogo .num')].map((n) => n.textContent),
      status: document.getElementById('jogoStatus').textContent,
      cartaoDePosicao: !document.getElementById('jgPosicao').hidden
    })`);
    await foto('tela-jogar-da-posicao.png');
    await js(`document.getElementById('jgDesistir').click()`);
    for (let i = 0; i < 60; i++) {
      if (await js<boolean>(`document.getElementById('jogoFimTexto').textContent.includes('gravada')`)) break;
      await wait(250);
    }
    await js(`document.getElementById('jgVer').click()`);
    await wait(1200);
    const gravada = await js<unknown>(`({
      evento: [...document.querySelectorAll('#infoPartida dd')].map((d) => d.textContent).join(' | '),
      lances: [...document.querySelectorAll('#lances button')].map((b) => b.textContent),
      numeros: [...document.querySelectorAll('#lances .num')].map((n) => n.textContent),
      etiquetaVariante: document.querySelector('#listaPartidas .item.ativo .variante')?.textContent ?? null
    })`);
    aPartirDaqui = { move: move, config, jogando, gravada };
  }

  // playing against Maia for real: drags e2->e4 with the mouse, waits for the reply, resigns and checks the saving
  let jogada: unknown = null;
  if (pastaMotores) {
    await js(`document.querySelector('[data-view="jogar"]').click(); document.getElementById('jgNova')?.click()`);
    await wait(900);
    await js(`(() => {
      const sel = document.getElementById('jgMotor');
      const op = [...sel.options].find((o) => o.textContent === 'Maia 1100');
      if (op) sel.value = op.value;
      document.getElementById('jgCor').value = 'w';
      document.getElementById('jgAnalisar').checked = false;
      for (const id of ['jgMotor', 'jgCor', 'jgAnalisar']) document.getElementById(id).dispatchEvent(new Event('change'));
    })()`);
    await foto('tela-jogar-config.png');
    await js(`document.getElementById('jgComecar').click()`);
    for (let i = 0; i < 60; i++) {
      if (await js<boolean>(`!document.getElementById('jogoArea').hidden`)) break;
      await wait(250);
    }
    await wait(500);
    const casa = (c: string) =>
      js<{ x: number; y: number }>(`(() => {
        const r = document.querySelector('#tabuleiroJogo cg-board').getBoundingClientRect();
        const s = r.width / 8;
        const f = '${c}'.charCodeAt(0) - 97, rk = Number('${c}'[1]);
        return { x: r.left + (f + 0.5) * s, y: r.top + (8 - rk + 0.5) * s };
      })()`);
    const de = await casa('e2');
    const para = await casa('e4');
    const mouse = (type: 'mouseMove' | 'mouseDown' | 'mouseUp', p: { x: number; y: number }) =>
      win.webContents.sendInputEvent({ type, x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 });
    mouse('mouseMove', de);
    await wait(80);
    mouse('mouseDown', de);
    await wait(250);
    // with the piece held: the origin square is marked and the legal destinations (e3 and e4) appear
    const selecao = await js<unknown>(`({
      selecionadas: document.querySelectorAll('#tabuleiroJogo square.selected').length,
      destinos: document.querySelectorAll('#tabuleiroJogo square.move-dest').length
    })`);
    await foto('tela-selecao.png');
    for (let k = 1; k <= 6; k++) {
      mouse('mouseMove', { x: de.x + ((para.x - de.x) * k) / 6, y: de.y + ((para.y - de.y) * k) / 6 });
      await wait(40);
    }
    mouse('mouseUp', para);
    for (let i = 0; i < 80; i++) {
      if ((await js<number>(`document.querySelectorAll('#lancesJogo button').length`)) >= 2) break;
      await wait(250);
    }
    await wait(400);
    const durante = await js<unknown>(`({
      lances: [...document.querySelectorAll('#lancesJogo button')].map((b) => b.textContent),
      status: document.getElementById('jogoStatus').textContent,
      relogios: [...document.querySelectorAll('#jogoArea .relogio')].map((r) => r.textContent),
      pecas: document.querySelectorAll('#tabuleiroJogo cg-board piece').length
    })`);
    await foto('tela-jogando.png');

    await js(`window.confirm = () => true; document.getElementById('jgDesistir').click()`);
    for (let i = 0; i < 60; i++) {
      if (await js<boolean>(`document.getElementById('jogoFimTexto').textContent.includes('gravada')`)) break;
      await wait(250);
    }
    const end = await js<string>(`document.getElementById('jogoFimTexto').textContent`);
    await foto('tela-jogo-fim.png');
    await js(`document.getElementById('jgVer').click()`);
    await wait(1200);
    const salva = await js<unknown>(`({
      partidasNaLista: document.querySelectorAll('#listaPartidas .item').length,
      jogadores: [...document.querySelectorAll('#areaPartida .jogador .nome')].map((n) => n.textContent),
      origem: [...document.querySelectorAll('#infoPartida dd')].map((d) => d.textContent).join(' | '),
      selecionada: document.querySelector('#listaPartidas .item.ativo .nomes')?.textContent ?? null
    })`);
    jogada = { selecao, durante, end: end, salva };

    // the Play choices survive reopening the app: changes 4 fields on screen, reloads and checks
    await js(`(() => {
      document.querySelector('[data-view="jogar"]').click();
      document.getElementById('jgNova').click();
    })()`);
    await wait(600);
    await js(`(() => {
      const mudar = (id, v) => { const el = document.getElementById(id); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change')); };
      const sel = document.getElementById('jgMotor');
      mudar('jgMotor', [...sel.options].find((o) => o.textContent === 'Maia 1600').value);
      mudar('jgCor', 'b');
      mudar('jgTempo', '5+3');
      mudar('jgAnalisar', true);
    })()`);
    await wait(500); // lets the saving finish
    const recarregou = new Promise<void>((ok) => win.webContents.once('did-finish-load', () => ok()));
    win.webContents.reload();
    await recarregou;
    await wait(800);
    await js(`document.querySelector('[data-view="jogar"]').click()`);
    await wait(1500);
    const lembrou = await js<unknown>(`({
      adversario: document.getElementById('jgMotor').selectedOptions[0]?.textContent,
      cor: document.getElementById('jgCor').value,
      tempo: document.getElementById('jgTempo').value,
      analisar: document.getElementById('jgAnalisar').checked
    })`);
    jogada = { ...(jogada as object), lembrou, botaoVoltar: 'Voltar à lista de partidas' };
  }

  const tela = await js<unknown>(`({
    linhas: document.querySelectorAll('#listaPartidas .item').length,
    total: document.querySelector('#total')?.textContent ?? null,
    linhasMotores: document.querySelectorAll('#tabelaMotores tbody tr').length
  })`);

  // imports the real ChessLog backup through the Settings screen and does the "homework" (labeling a loss)
  let chesslog: unknown = null;
  if (process.env['BLUNDERFIND_SMOKE_CHESSLOG']) {
    await js(`document.querySelector('[data-view="ajustes"]').click()`);
    await wait(400);
    await js(`document.getElementById('ajImportarChessLog').click()`);
    let relato = '';
    for (let i = 0; i < 240; i++) {
      relato = await js<string>(`document.getElementById('ajChessLogResultado').textContent`);
      if (relato.includes('Backup lido') || relato.includes('Não consegui')) break;
      await wait(500);
    }
    await foto('tela-chesslog-importado.png');
    await js(`document.querySelector('[data-view="partidas"]').click()`);
    await wait(1200);
    const lista = await js<unknown>(`({
      total: document.getElementById('total').textContent,
      tarefa: document.getElementById('tarefaTexto').textContent,
      progresso: document.getElementById('tarefaProg').value,
      semAvaliacao: { escondido: document.getElementById('btnAnalisarTodas').hidden, texto: document.getElementById('btnAnalisarTodas').textContent },
      aprofundar: { escondido: document.getElementById('btnAprofundar').hidden, texto: document.getElementById('btnAprofundar').textContent }
    })`);
    // the "homework" filter and the jump to the next loss without a label
    await js(`(() => { const s = document.getElementById('filtroMeu'); s.value = 'tarefa'; s.dispatchEvent(new Event('change')); })()`);
    await wait(600);
    const itensDaTarefa = await js<number>(`document.querySelectorAll('#listaPartidas .item').length`);
    await js(`document.getElementById('btnProximaDerrota').click()`);
    await wait(1500);
    const aberta = await js<unknown>(`({
      abaNotas: document.getElementById('abaNotas').classList.contains('ativa'),
      partida: document.querySelector('#listaPartidas .item.ativo .nomes')?.textContent ?? null,
      etiquetasDisponiveis: [...document.querySelectorAll('#chipsEtiquetas button')].map((b) => b.textContent)
    })`);
    // label and annotation
    await js(`[...document.querySelectorAll('#chipsEtiquetas button')].find((b) => ['Peças soltas', 'Loose pieces'].includes(b.textContent)).click()`);
    await wait(800);
    await js(`(() => { const t = document.getElementById('txtNotas'); t.value = 'Deixei a torre solta e perdi material.'; t.dispatchEvent(new Event('change')); })()`);
    await wait(800);
    const depois = await js<unknown>(`({
      tarefa: document.getElementById('tarefaTexto').textContent,
      chipsAtivos: [...document.querySelectorAll('#chipsEtiquetas button.ativa')].map((b) => b.textContent),
      salvo: document.getElementById('notasSalvo').textContent
    })`);
    await foto('tela-etiquetando.png');
    // did the saving reach the main process?
    const gravado = await js<unknown>(`window.api.list().then((l) => ({
      comEtiqueta: l.filter((p) => p.tags.length).length,
      comNotas: l.filter((p) => p.hasNotes).length
    }))`);
    // the game that came with Take Take Take, per-move comments and marks
    await js(`(() => { const s = document.getElementById('filtroMeu'); s.value = 'todas'; s.dispatchEvent(new Event('change')); })()`);
    await wait(500);
    // the backup game that has a Take Take Take summary, per-move comments and marks (opponent AhmedFathyJad)
    await js(`[...document.querySelectorAll('#listaPartidas .item')].find((li) => li.textContent.includes('AhmedFathyJad'))?.click()`);
    await wait(1500);
    const ttt = await js<unknown>(`({
      link: document.getElementById('tttLink').value,
      textoTtt: document.getElementById('tttTexto').value.slice(0, 60),
      etiquetas: [...document.querySelectorAll('#chipsEtiquetas button.ativa')].map((b) => b.textContent)
    })`);
    await js(`document.getElementById('abaLances').click()`);
    await js(`document.querySelector('#lances button').click()`);
    await wait(400);
    const marks = await js<unknown>(`({
      lancesMarcados: [...document.querySelectorAll('#lances button')].filter((b) => b.style.boxShadow).length,
      comentario: document.getElementById('comentarioLance').textContent.slice(0, 90)
    })`);
    chesslog = { relato, lista, itensDaTarefa, aberta, depois, gravado, ttt, marks: marks };

    // Charts page with the profile's BASE, the list of the BASE's games and opening one of them at the decisive move
    await js(`document.querySelector('[data-view="graficos"]').click()`);
    for (let i = 0; i < 240; i++) {
      if (await js<boolean>(`!document.getElementById('grConteudo').hidden`)) break;
      await wait(500);
    }
    const hero = await js<unknown>(`({
      classe: document.getElementById('baseHero').className,
      selo: document.querySelector('#baseHero .selo')?.textContent,
      numero: document.querySelector('#baseHero .numero')?.textContent,
      legenda: document.querySelector('#baseHero .legenda')?.textContent,
      titulo: document.querySelector('#baseHero h2')?.textContent,
      frase: document.querySelector('#baseHero .frase')?.textContent,
      composicao: [...document.querySelectorAll('#baseHero .comp-linha')].map((l) => l.textContent),
      outros: [...document.querySelectorAll('#grOutros .achado h3')].map((h) => h.textContent),
      kpis: [...document.querySelectorAll('#grKpis .kpi')].map((k) => k.textContent),
      contagem: document.getElementById('grContagem').textContent
    })`);
    await foto('tela-graficos.png');
    await js(`document.getElementById('grRitmo').scrollIntoView({ block: 'start' })`);
    await wait(500);
    await foto('tela-ritmo.png');
    await js(`window.scrollTo(0, 0); document.querySelector('#viewGraficos').scrollTop = 0`);
    await js(`document.querySelector('#baseHero button').click()`);
    await wait(600);
    const listaBase = await js<unknown>(`({
      linhas: document.querySelectorAll('#grPartidasDoAchado tbody tr').length,
      titulo: document.querySelector('#grPartidasDoAchado h3')?.textContent,
      aprofundar: document.querySelector('#grPartidasDoAchado button.secundario')?.textContent ?? null
    })`);
    await js(`document.querySelector('#grPartidasDoAchado tbody button').click()`);
    await wait(1800);
    const abriu = await js<unknown>(`({
      naTelaDePartidas: !document.getElementById('viewPartidas').hidden,
      partida: document.querySelector('#listaPartidas .item.ativo .nomes')?.textContent ?? null,
      lanceAtual: document.querySelector('#lances button.atual')?.textContent ?? null,
      comentario: document.getElementById('comentarioLance').textContent.slice(0, 110)
    })`);
    // mistake arrows: after the move (red) and in the previous position (green/yellow)
    const medirSetas = () =>
      js<unknown>(`({
        setas: document.querySelectorAll('#tabuleiro .cg-shapes line').length,
        legenda: document.getElementById('legendaSetas').textContent
      })`);
    const setasDepois = await medirSetas();
    await foto('tela-setas-depois.png');
    await js(`document.getElementById('btnAnterior').click()`);
    await wait(600);
    const setasAntes = await medirSetas();
    await foto('tela-setas-antes.png');
    await js(`document.getElementById('chkSetas').click()`);
    await wait(300);
    const setasDesligadas = await medirSetas();
    await js(`document.getElementById('chkSetas').click()`);
    // automatic label suggestion (the "real label"): on a SECOND game of the BASE (the first was already labeled in
    // the homework), it appears in the Notes tab and applies with one click
    await js(`document.querySelector('[data-view="graficos"]').click()`);
    for (let i = 0; i < 120; i++) {
      if (await js<boolean>(`!document.getElementById('grConteudo').hidden`)) break;
      await wait(500);
    }
    await js(`document.querySelector('#baseHero button').click()`);
    await wait(600);
    await js(`document.querySelector('#grPartidasDoAchado tbody tr:nth-child(2) button').click()`);
    await wait(1800);
    await js(`document.getElementById('abaNotas').click()`);
    await wait(300);
    const sugestao = await js<unknown>(`({
      visivel: !document.getElementById('sugestaoEtiqueta').hidden,
      texto: document.getElementById('sugestaoTexto').textContent
    })`);
    await js(`document.getElementById('btnAceitarSugestao').click()`);
    await wait(900);
    const sugestaoAplicada = await js<unknown>(`({
      etiquetasAtivas: [...document.querySelectorAll('#chipsEtiquetas button.ativa')].map((b) => b.textContent),
      texto: document.getElementById('sugestaoTexto').textContent,
      botaoVisivel: !document.getElementById('btnAceitarSugestao').hidden
    })`);
    chesslog = { ...(chesslog as object), hero, listaBase, abriu, setasDepois, setasAntes, setasDesligadas, sugestao, sugestaoAplicada };
  }
  writeFileSync(saida, JSON.stringify({ result: result, segundo, engines: engines, tela, start: start, partida, material, escala, zoom, confirmacao, analiseTela, aPartirDaqui, jogada, chesslog, errors: errors }, null, 2), 'utf8');
  app.quit();
}

/**
 * One program at a time: two open together would write to the same files (library, annotations, settings) and what
 * one saves would erase what the other changed. Whoever tries to open the second one brings the first one's window to
 * the front; if the program on disk was rebuilt since it started (the shortcut builds before opening), the first one
 * restarts to show the new version. (The automatic test opens several, each with its own test files, so it does not use
 * the lock.)
 */
const firstInstance = smoke || app.requestSingleInstanceLock();
if (!firstInstance) app.quit();
/** When the program on disk was written: it changes with every build. */
const builtAt = (): number => {
  try {
    return statSync(__filename).mtimeMs;
  } catch {
    return 0; // being rewritten right now: leave things as they are
  }
};
const runningBuild = builtAt();
let askingRestart = false;

/** Restarts to load the new build. With something in progress, it asks first and the default is to keep the window. */
async function restartIfRebuilt(win: BrowserWindow): Promise<void> {
  if (askingRestart || builtAt() <= runningBuild) return;
  const busy = [
    queue.state().active || running.analysis > 0 ? tm('dlg.restart.analysis') : '',
    running.files > 0 ? tm('dlg.restart.files') : '',
    sessao ? tm('dlg.restart.game') : '',
  ].filter(Boolean);
  if (busy.length > 0) {
    askingRestart = true;
    const answer = await dialog.showMessageBox(win, {
      type: 'question',
      title: 'BlunderFind',
      message: tm('dlg.restart.message'),
      detail: busy.map((line) => `• ${line}`).join('\n'),
      buttons: [tm('dlg.restart.keep'), tm('dlg.restart.now')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    askingRestart = false;
    if (answer.response !== 1) return;
  }
  app.releaseSingleInstanceLock();
  app.relaunch();
  app.quit();
}

app.on('second-instance', () => {
  if (!savedWindow) return;
  if (savedWindow.isMinimized()) savedWindow.restore();
  savedWindow.focus();
  void restartIfRebuilt(savedWindow);
});

void app.whenReady().then(() => {
  if (!firstInstance) return;
  // the app does not use Electron's default menu; removing it before creating the window keeps Windows from
  // readjusting the height at every opening (the window used to grow a few pixels each time it was reopened)
  Menu.setApplicationMenu(null);
  registry = new ProfileRegistry(app.getPath('userData'));
  catalog = new EngineCatalog(
    smoke ? process.env['BLUNDERFIND_SMOKE_ENGINE_CATALOG'] : join(app.getPath('userData'), 'motores.json'),
  );
  const dados = app.getPath('userData');
  config = new ConfigFile(smoke ? process.env['BLUNDERFIND_SMOKE_CONFIG'] : join(dados, 'config.json'));
  bindProfile();
  queue = createQueue();
  registerIpc();
  savedWindow = createWindow();
  // libraries saved by old versions have ids that do not match today's formula: fix once, with the window already
  // open
  if (library.needsIdFix) {
    idCorrection = library
      .fixIds(
        (mudou) => {
          store.rename(mudou);
          annotationStore.renameIds(mudou);
          extrasStore.renameIds(mudou);
        },
        (done, total) => savedWindow?.webContents.send('biblioteca:atualizando', { done: done, total }),
      )
      .then(() => undefined);
  }
  if (smoke) void runSmoke(savedWindow);
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => void sessao?.finish());
