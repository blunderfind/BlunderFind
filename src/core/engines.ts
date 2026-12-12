import { translatableError } from './i18n';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { cpus } from 'node:os';
import { Chess } from 'chess.js';
import { UciEngine, type EngineIdentity, type GoLimit } from './uci';
import { fromLegacy } from './legacyKeys';

export type EngineFamily = 'stockfish' | 'lc0' | 'maia' | 'patricia' | 'uci';

export interface EngineConfig {
  /** stable across searches: relative path + network */
  id: string;
  name: string;
  family: EngineFamily;
  exe: string;
  args: string[];
  /** UCI options applied on opening (only the ones the engine declares) */
  options: Record<string, string>;
  /** "id name" reported by the engine itself */
  version: string;
  author?: string;
  optionCount: number;
}

export interface Ignored {
  path: string;
  reason: string;
}

export interface SearchResult {
  engines: EngineConfig[];
  ignored: Ignored[];
}

export type TestResult =
  | { ok: true; name: string; best: string; san?: string; cp?: number; mate?: number; depth?: number; nodes?: number; ms: number }
  | { ok: false; error: string };

export interface EnginesState {
  folder?: string;
  engines: EngineConfig[];
}

const IGNORED_EXE = /^(unins|setup|install|vc_?redist|crash|update)/i;
const NETWORK = /\.pb(\.gz)?$/i;
const MAIA = /^maia-(\d+)\.pb(\.gz)?$/i;

/** Limit used in the real analysis. Maia is weak on purpose: 1 node = "human" play. */
export function defaultLimit(f: EngineFamily): GoLimit {
  if (f === 'maia') return { nodes: 1 };
  if (f === 'lc0') return { nodes: 800 };
  return { depth: 16 };
}

/** Short limit, only for the "Test" button. */
function testLimit(f: EngineFamily): GoLimit {
  if (f === 'maia') return { nodes: 1 };
  if (f === 'lc0') return { nodes: 50 };
  return { depth: 10 };
}

function classificar(nome: string): EngineFamily {
  if (/stockfish/i.test(nome)) return 'stockfish';
  if (/lc0|leela/i.test(nome)) return 'lc0';
  if (/patricia/i.test(nome)) return 'patricia';
  return 'uci';
}

function defaultOptions(f: EngineFamily): Record<string, string> {
  if (f === 'lc0' || f === 'maia') return {};
  return { Threads: String(Math.max(1, Math.floor(cpus().length / 2))), Hash: '128' };
}

function slug(texto: string): string {
  return texto.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function prettyName(identidade: string): string {
  return identidade.replace(/\s+(dev|[0-9a-f]{6,})\b.*$/i, '').trim() || identidade;
}

/** Opens the executable, confirms it speaks UCI and returns the entries it generates (Lc0 can generate several). */
export async function inspectExe(exe: string, raiz: string): Promise<{ engines: EngineConfig[] } | { error: string }> {
  const motor = UciEngine.open({ exe });
  let id: EngineIdentity;
  try {
    id = await motor.present(10_000);
  } catch (e) {
    await motor.finish().catch(() => undefined);
    return { error: e instanceof Error ? e.message : translatableError('err.unknown').message };
  }
  await motor.finish().catch(() => undefined);

  const familia = classificar(id.name);
  const rel = relative(raiz, exe) || basename(exe);
  const comum = { exe, version: id.name, author: id.author, optionCount: id.options.length };
  const unico = (): EngineConfig => ({
    id: slug(rel),
    name: prettyName(id.name),
    family: familia,
    args: [],
    options: defaultOptions(familia),
    ...comum,
  });

  if (familia !== 'lc0') return { engines: [unico()] };

  // Lc0 needs a neural network: each network next to the executable becomes an entry
  const redes = readdirSync(dirname(exe)).filter((n) => NETWORK.test(n)).sort();
  if (redes.length === 0) return { engines: [unico()] };
  const engines = redes.map((rede): EngineConfig => {
    const maia = MAIA.exec(rede);
    const f: EngineFamily = maia ? 'maia' : 'lc0';
    return {
      id: slug(`${rel}-${rede}`),
      name: maia ? `Maia ${maia[1]}` : `${prettyName(id.name)} · net ${rede.replace(NETWORK, '')}`,
      family: f,
      args: [`--weights=${join(dirname(exe), rede)}`],
      options: defaultOptions(f),
      ...comum,
    };
  });
  return { engines: engines };
}

/** The first bytes of a native program: ELF (Linux) or Mach-O (macOS). */
export function nativeHeader(b: Uint8Array): boolean {
  if (b.length < 4) return false;
  const elf = b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46;
  const macho = ((b[0] === 0xcf || b[0] === 0xce) && b[1] === 0xfa && b[2] === 0xed && b[3] === 0xfe) || (b[0] === 0xca && b[1] === 0xfe && b[2] === 0xba && b[3] === 0xbe);
  return elf || macho;
}

function parseHeader(caminho: string): Uint8Array {
  const buf = new Uint8Array(4);
  let fd: number | undefined;
  try {
    fd = openSync(caminho, 'r');
    readSync(fd, buf, 0, 4, 0);
  } catch {
    return new Uint8Array(0);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  return buf;
}

/**
 * Can a file be an engine? On Windows, an .exe. On Linux and macOS there is no extension: a native program counts
 * (ELF or Mach-O header) with execute permission that is not a library (.so/.dylib). The program then confirms each
 * candidate by talking UCI to it, so a false positive just becomes "ignored".
 */
export function canBeEngine(
  nome: string,
  tamanho: number,
  modo: number,
  cabecalho: () => Uint8Array,
  plataforma: NodeJS.Platform = process.platform,
): boolean {
  if (IGNORED_EXE.test(nome) || tamanho <= 200 * 1024) return false;
  if (plataforma === 'win32') return /\.exe$/i.test(nome);
  if ((modo & 0o111) === 0 || /\.(so|dylib)(\.|$)/i.test(nome)) return false;
  return nativeHeader(cabecalho());
}

function findExecutables(pasta: string, profundidade = 0): string[] {
  const achados: string[] = [];
  let nomes: string[];
  try {
    nomes = readdirSync(pasta);
  } catch {
    return achados;
  }
  for (const nome of nomes) {
    const caminho = join(pasta, nome);
    let info;
    try {
      info = statSync(caminho);
    } catch {
      continue;
    }
    if (info.isDirectory()) {
      if (profundidade < 3 && !nome.startsWith('.')) achados.push(...findExecutables(caminho, profundidade + 1));
    } else if (canBeEngine(nome, info.size, info.mode, () => parseHeader(caminho))) {
      achados.push(caminho);
    }
  }
  return achados;
}

/** When two executables generate the same name (lc0.exe and lc0_dnnl.exe), the file name breaks the tie. */
function breakNameTies(motores: EngineConfig[]): void {
  const contagem = new Map<string, number>();
  for (const m of motores) contagem.set(m.name, (contagem.get(m.name) ?? 0) + 1);
  for (const m of motores) if ((contagem.get(m.name) ?? 0) > 1) m.name = `${m.name} [${basename(m.exe)}]`;
}

/** Looks for UCI engines in a folder (up to 3 levels) and confirms each one by talking to it. */
export async function discover(pasta: string): Promise<SearchResult> {
  const engines: EngineConfig[] = [];
  const ignorados: Ignored[] = [];
  for (const exe of findExecutables(pasta)) {
    const r = await inspectExe(exe, pasta);
    if ('error' in r) ignorados.push({ path: relative(pasta, exe), reason: r.error });
    else engines.push(...r.engines);
  }
  breakNameTies(engines);
  return { engines: engines, ignored: ignorados };
}

/** Opens the engine already configured (network, Threads, Hash...) and ready to analyze. */
export async function openConfigured(
  cfg: EngineConfig,
  /**
   * options that apply only this time and override those of the configuration (for example, the threads of a parallel
   * analysis)
   */
  extras: Record<string, string> = {},
): Promise<{ engine: UciEngine; identidade: EngineIdentity }> {
  const motor = UciEngine.open({ exe: cfg.exe, args: cfg.args });
  try {
    const identidade = await motor.present(15_000);
    const declaradas = new Set(identidade.options.map((o) => o.name));
    for (const [nome, valor] of Object.entries({ ...cfg.options, ...extras })) {
      if (declaradas.has(nome)) await motor.setOption(nome, valor);
    }
    await motor.ready();
    return { engine: motor, identidade };
  } catch (e) {
    await motor.finish().catch(() => undefined);
    throw e;
  }
}

function uciToSan(uci: string): string | undefined {
  try {
    const xadrez = new Chess();
    const lance = xadrez.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return lance.san;
  } catch {
    return undefined;
  }
}

/**
 * Opens the engine, analyzes the starting position with a short limit and closes. It proves the engine really works.
 */
export async function testEngine(cfg: EngineConfig): Promise<TestResult> {
  const inicio = Date.now();
  let opened: Awaited<ReturnType<typeof openConfigured>> | undefined;
  try {
    opened = await openConfigured(cfg);
    const r = await opened.engine.analyze({}, testLimit(cfg.family), undefined, 60_000);
    if (r.best === '(none)') return { ok: false, error: translatableError('err.engine_nomove').message };
    return {
      ok: true,
      name: opened.identidade.name,
      best: r.best,
      san: uciToSan(r.best),
      cp: r.info.cp,
      mate: r.info.mate,
      depth: r.info.depth,
      nodes: r.info.nodes,
      ms: Date.now() - inicio,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : translatableError('err.unknown').message };
  } finally {
    await opened?.engine.finish().catch(() => undefined);
  }
}

interface ArquivoMotores {
  version: 1;
  folder?: string;
  engines: EngineConfig[];
}

/** Engines known to the app, stored in JSON. */
export class EngineCatalog {
  private folder?: string;
  private engines = new Map<string, EngineConfig>();

  constructor(private readonly caminho?: string) {
    if (caminho && existsSync(caminho)) {
      try {
        const dados = fromLegacy<ArquivoMotores>(JSON.parse(readFileSync(caminho, 'utf8')));
        this.folder = dados.folder;
        for (const m of dados.engines ?? []) this.engines.set(m.id, m);
      } catch {
        // corrupted file: start empty
      }
    }
  }

  state(): EnginesState {
    return { folder: this.folder, engines: [...this.engines.values()] };
  }

  get(id: string): EngineConfig | undefined {
    return this.engines.get(id);
  }

  /** Replaces the whole list with the result of a folder search. */
  setFolder(pasta: string, achados: EngineConfig[]): void {
    this.folder = pasta;
    this.engines = new Map(achados.map((m) => [m.id, m]));
    this.save();
  }

  add(novos: EngineConfig[]): void {
    for (const m of novos) this.engines.set(m.id, m);
    this.save();
  }

  remove(id: string): void {
    this.engines.delete(id);
    this.save();
  }

  private save(): void {
    if (!this.caminho) return;
    mkdirSync(dirname(this.caminho), { recursive: true });
    const tmp = `${this.caminho}.tmp`;
    const dados: ArquivoMotores = { version: 1, folder: this.folder, engines: [...this.engines.values()] };
    writeFileSync(tmp, JSON.stringify(dados, null, 2), 'utf8');
    renameSync(tmp, this.caminho);
  }
}
