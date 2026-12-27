import { gunzipSync, gzipSync } from 'node:zlib';
import type { SavedAnalysis, AnalysisStore } from './analysis';
import { normalizeExtras, type ExtrasStore, type Extras } from './extras';
import { normalizeAnnotation, hasContent, type Annotation, type AnnotationStore, type Tag } from './annotations';
import type { ConfigFile, Config, ConfigEntry } from './config';
import type { Library } from './library';
import { clearScreenPrefs, type ScreenPrefs } from './screenPrefs';
import { fromLegacy } from './legacyKeys';

/**
 * "Change computer": a single file with everything the user built (games, labels, annotations, analyses and
 * settings), to carry between Windows and Linux. Engines do NOT go along (paths and programs change from system to
 * system; on the new computer the user just chooses the engines folder).
 *
 * Restoring never deletes: it merges into what already exists, and what the user already wrote on the new computer
 * takes priority. The file comes from outside, so it is treated as data: everything is validated and the games are
 * re-read from the PGN.
 */

export const FORMAT = 'blunderfind-backup';
const BYTES_LIMIT = 500 * 1024 * 1024;

export interface Bundle {
  format: typeof FORMAT;
  version: 1;
  createdAt: string;
  /** each game's PGN text (the id and the fields are recomputed when restoring) */
  pgns: string[];
  tags: Tag[];
  annotations: Record<string, Annotation>;
  analyses: Record<string, SavedAnalysis>;
  /** complementary data per game (clocks...); old backups do not have it */
  extras: Record<string, Extras>;
  /** settings, without the engine choice */
  config: ConfigEntry;
  screenPrefs: ScreenPrefs;
}

export interface ExportResult {
  games: number;
  withAnnotations: number;
  analyses: number;
  bytes: number;
}

export interface RestoreResult {
  added: number;
  duplicates: number;
  failures: number;
  annotations: number;
  analyses: number;
  /** games that received complementary data (clocks...) */
  extras: number;
  newTags: string[];
  screenPrefs: ScreenPrefs;
}

export class InvalidBundle extends Error {}

/**
 * The settings that travel: everything except the engine choice (the engine id depends on the path on the computer).
 */
function bundleConfig(c: Config): ConfigEntry {
  const { analysisEngineId: _motor, game: jogo, ...resto } = c;
  const { engineId: _motorJogo, ...jogoSemMotor } = jogo;
  return { ...resto, game: jogoSemMotor };
}

export function createBundle(
  biblioteca: Library,
  anotacoes: AnnotationStore,
  analises: AnalysisStore,
  config: Config,
  prefsTela: ScreenPrefs,
  complementos?: ExtrasStore,
): Bundle {
  const jogos: Record<string, Annotation> = {};
  for (const [id, a] of anotacoes.allGames()) jogos[id] = a;
  const salvas: Record<string, SavedAnalysis> = {};
  for (const id of analises.ids()) {
    const a = analises.get(id);
    if (a) salvas[id] = a;
  }
  return {
    format: FORMAT,
    version: 1,
    createdAt: new Date().toISOString(),
    pgns: biblioteca.allGames().map((p) => p.pgn),
    tags: anotacoes.tags(),
    annotations: jogos,
    analyses: salvas,
    extras: Object.fromEntries(complementos?.all() ?? []),
    config: bundleConfig(config),
    screenPrefs: clearScreenPrefs(prefsTela),
  };
}

export const serialize = (p: Bundle): Buffer => gzipSync(Buffer.from(JSON.stringify(p), 'utf8'));

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const validAnalysis = (a: unknown): a is SavedAnalysis => isObject(a) && a['version'] === 1 && Array.isArray(a['positions']);

/** Opens and checks a backup file. Anything outside the format becomes `PacoteInvalido` (nothing is applied). */
export function readBundle(bytes: Uint8Array): Bundle {
  let json: unknown;
  try {
    json = fromLegacy(JSON.parse(gunzipSync(bytes, { maxOutputLength: BYTES_LIMIT }).toString('utf8')));
  } catch {
    throw new InvalidBundle('não é um arquivo de backup');
  }
  if (!isObject(json) || json['format'] !== FORMAT || json['version'] !== 1) throw new InvalidBundle('formato desconhecido');
  const pgns = Array.isArray(json['pgns']) ? json['pgns'].filter((x): x is string => typeof x === 'string') : [];
  const tags = (Array.isArray(json['tags']) ? json['tags'] : [])
    .filter((e): e is Record<string, unknown> => isObject(e) && typeof e['name'] === 'string')
    .map((e) => ({ name: String(e['name']), description: typeof e['description'] === 'string' ? e['description'] : '' }));
  const annotationStore: Record<string, Annotation> = {};
  if (isObject(json['annotations'])) for (const [id, a] of Object.entries(json['annotations'])) annotationStore[id] = normalizeAnnotation(a);
  const analises: Record<string, SavedAnalysis> = {};
  if (isObject(json['analyses'])) for (const [id, a] of Object.entries(json['analyses'])) if (validAnalysis(a)) analises[id] = a;
  const extrasStore: Record<string, Extras> = {};
  if (isObject(json['extras'])) {
    for (const [id, c] of Object.entries(json['extras'])) {
      const limpo = normalizeExtras(c);
      if (limpo) extrasStore[id] = limpo;
    }
  }
  return {
    format: FORMAT,
    version: 1,
    createdAt: typeof json['createdAt'] === 'string' ? json['createdAt'] : '',
    pgns,
    tags: tags,
    annotations: annotationStore,
    analyses: analises,
    extras: extrasStore,
    config: isObject(json['config']) ? (json['config'] as ConfigEntry) : {},
    screenPrefs: clearScreenPrefs(json['screenPrefs']),
  };
}

export interface RestoreOptions {
  /** false for the example games: nothing of the settings or names is touched */
  settings?: boolean;
  /** restoring into a profile other than the main one: its names are added there and the settings stay */
  profileNames?: (names: string[]) => void;
}

/**
 * Merges the package into what already exists here, without deleting or overwriting what the user already has. Games
 * come in batches.
 */
export async function applyBundle(
  p: Bundle,
  biblioteca: Library,
  anotacoes: AnnotationStore,
  analises: AnalysisStore,
  config: ConfigFile,
  complementos?: ExtrasStore,
  aoProgresso?: (feitas: number, total: number) => void,
  opcoes: RestoreOptions = {},
): Promise<RestoreResult> {
  // settings only take the package's on a program that has no game of its own yet (the change of computer)
  const fresh = biblioteca.list().every((g) => g.example);
  // the games are re-read from the PGN: the ids come from the same computation as always and nothing comes ready-made
  // from outside
  const importacao = await biblioteca.importTextAsync(p.pgns.join('\n\n'), {}, aoProgresso);

  const etiquetasNovas = anotacoes.addTags(p.tags);
  const doPacote = new Map<string, Annotation>();
  for (const [id, a] of Object.entries(p.annotations)) if (biblioteca.get(id) && hasContent(a)) doPacote.set(id, a);
  const anotacoesMescladas = anotacoes.mergeMany(doPacote);

  const jaTem = analises.ids();
  let analisesNovas = 0;
  for (const [id, a] of Object.entries(p.analyses)) {
    if (!biblioteca.get(id) || jaTem.has(id)) continue; // the analysis that already exists here stays
    analises.save(id, a);
    analisesNovas++;
  }

  // complementary data: only the games that exist here and only the layer they do not have yet
  const doPacoteComplementos = new Map<string, Extras>();
  for (const [id, c] of Object.entries(p.extras)) if (biblioteca.get(id)) doPacoteComplementos.set(id, c);
  const complementosNovos = complementos ? complementos.merge(doPacoteComplementos) : 0;

  // settings: player names add up. The rest comes from the package only when this program is new; the language and the
  // engine choice never travel. In another profile only the names of that profile change. The example games come without
  // settings: loading them never touches yours.
  const takesSettings = opcoes.settings !== false && !opcoes.profileNames && fresh;
  const names = Array.isArray(p.config.myNames) ? p.config.myNames : [];
  if (opcoes.settings !== false) {
    if (opcoes.profileNames) opcoes.profileNames(names);
    else if (!fresh) config.save({ myNames: [...config.get().myNames, ...names] });
  }
  if (takesSettings) {
    const current = config.get();
    const { analysisEngineId: _m, game: jogo, ...resto } = p.config;
    const { engineId: _mj, ...jogoSemMotor } = jogo ?? {};
    config.save({ ...resto, language: current.language, game: jogoSemMotor, myNames: [...current.myNames, ...names] });
  }

  return {
    added: importacao.added,
    duplicates: importacao.duplicates,
    failures: importacao.failures.length,
    annotations: anotacoesMescladas,
    analyses: analisesNovas,
    extras: complementosNovos,
    newTags: etiquetasNovas,
    screenPrefs: takesSettings ? p.screenPrefs : {},
  };
}
