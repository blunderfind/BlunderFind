import { translatableError, msg, type Msg } from './i18n';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { dirname } from 'node:path';

export interface UciOption {
  name: string;
  kind: 'check' | 'spin' | 'combo' | 'button' | 'string';
  isDefault?: string;
  min?: number;
  max?: number;
  options?: string[];
}

export interface EngineIdentity {
  name: string;
  author?: string;
  options: UciOption[];
}

/** An engine "info" line. The score (cp) is always from the point of view of whoever is to move. */
export interface UciInfo {
  depth?: number;
  multipv?: number;
  cp?: number;
  mate?: number;
  nodes?: number;
  nps?: number;
  timeMs?: number;
  pv?: string[];
}

export interface GoLimit {
  depth?: number;
  nodes?: number;
  movetimeMs?: number;
}

export interface GoResult {
  /** move in UCI notation (e2e4); "(none)" when there is no legal move */
  best: string;
  /** last analysis line of the main variation */
  info: UciInfo;
  /** the best lines in order (multipv 1, 2, 3...), each with the last evaluation received */
  lines: UciInfo[];
}

export interface ProcessConfig {
  exe: string;
  args?: string[];
}

const KINDS = new Set(['check', 'spin', 'combo', 'button', 'string']);

/** "option name Hash type spin default 16 min 1 max 4096" */
export function parseOption(linha: string): UciOption | null {
  const m = /^option name (.+?) type (\w+)(.*)$/.exec(linha.trim());
  if (!m || !KINDS.has(m[2]!)) return null;
  const resto = m[3] ?? '';
  const opcao: UciOption = { name: m[1]!, kind: m[2] as UciOption['kind'] };
  const padrao = / default (.*?)(?= min | max | var |$)/.exec(resto);
  if (padrao) opcao.isDefault = padrao[1]!.trim();
  const min = / min (-?\d+)/.exec(resto);
  if (min) opcao.min = Number(min[1]);
  const max = / max (-?\d+)/.exec(resto);
  if (max) opcao.max = Number(max[1]);
  const vars = [...resto.matchAll(/ var (.*?)(?= var |$)/g)].map((v) => v[1]!.trim());
  if (vars.length) opcao.options = vars;
  return opcao;
}

const NUMERIC: Record<string, keyof UciInfo> = {
  depth: 'depth',
  multipv: 'multipv',
  nodes: 'nodes',
  nps: 'nps',
  time: 'timeMs',
};

/** "info depth 12 score cp 31 nodes 9000 pv e2e4 e7e5". "info string" lines are ignored. */
export function parseInfo(linha: string): UciInfo | null {
  const t = linha.trim().split(/\s+/);
  if (t[0] !== 'info') return null;
  const info: UciInfo = {};
  let tem = false;
  for (let i = 1; i < t.length; i++) {
    const k = t[i]!;
    if (k === 'string' || k === 'currline' || k === 'refutation') break;
    if (k === 'pv') {
      info.pv = t.slice(i + 1);
      tem = true;
      break;
    }
    if (k === 'score') {
      const tipo = t[i + 1];
      const valor = Number(t[i + 2]);
      if ((tipo === 'cp' || tipo === 'mate') && Number.isFinite(valor)) {
        if (tipo === 'cp') info.cp = valor;
        else info.mate = valor;
        tem = true;
      }
      i += 2;
      continue;
    }
    const campo = NUMERIC[k];
    if (campo) {
      const valor = Number(t[i + 1]);
      if (Number.isFinite(valor)) {
        (info as Record<string, unknown>)[campo] = valor;
        tem = true;
      }
      i += 1;
    }
  }
  return tem ? info : null;
}

/** Talks to a UCI engine (Stockfish, Lc0, Maia, Patricia...) through a child process. */
export class UciEngine {
  private readonly ouvintes = new Set<(linha: string) => void>();
  private readonly aoFalhar = new Set<(e: Error) => void>();
  private resto = '';
  private falha: Error | null = null;
  private readonly saiu: Promise<void>;

  private constructor(private readonly proc: ChildProcessWithoutNullStreams) {
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (dados: string) => {
      this.resto += dados;
      const linhas = this.resto.split('\n');
      this.resto = linhas.pop() ?? '';
      for (const l of linhas) {
        const limpa = l.replace(/\r$/, '');
        for (const ou of [...this.ouvintes]) ou(limpa);
      }
    });
    // some engines write diagnostics to stderr; it is not an error. We keep the tail to explain an unexpected exit
    // (on Linux, it is where the system says which library is missing)
    let diagnostico = '';
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (texto: string) => {
      diagnostico = (diagnostico + texto).slice(-600);
    });
    proc.stdin.on('error', () => {
      // the engine closed its input; the failure is recorded by the exit event
    });
    this.saiu = new Promise<void>((ok) => {
      proc.on('error', (e) => {
        this.recordFailure(translatableError('err.engine_start', { reason: e.message }));
        ok();
      });
      proc.on('exit', (codigo) => {
        const motivo = diagnostico.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop();
        this.recordFailure(translatableError('err.engine_exit', { code: codigo ?? '?', detail: motivo ? `: ${motivo.slice(0, 200)}` : '' }));
        ok();
      });
    });
  }

  static open(cfg: ProcessConfig): UciEngine {
    const proc = spawn(cfg.exe, cfg.args ?? [], {
      cwd: dirname(cfg.exe), // Lc0 looks for DLLs and networks next to the executable
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return new UciEngine(proc);
  }

  private recordFailure(e: Error): void {
    if (this.falha) return;
    this.falha = e;
    for (const f of [...this.aoFalhar]) f(e);
  }

  private send(comando: string): void {
    if (this.falha) return;
    this.proc.stdin.write(`${comando}\n`);
  }

  /** Collects the lines received from now on until one satisfies `fim`. Register before sending. */
  private wait(
    fim: (linha: string) => boolean,
    ms: number,
    oque: Msg,
    aoLinha?: (linha: string) => void,
  ): Promise<string[]> {
    return new Promise((ok, erro) => {
      if (this.falha) return erro(this.falha);
      const linhas: string[] = [];
      const clear = () => {
        clearTimeout(timer);
        this.ouvintes.delete(ouvir);
        this.aoFalhar.delete(falhar);
      };
      const ouvir = (l: string) => {
        linhas.push(l);
        aoLinha?.(l);
        if (fim(l)) {
          clear();
          ok(linhas);
        }
      };
      const falhar = (e: Error) => {
        clear();
        erro(e);
      };
      const timer = setTimeout(() => {
        clear();
        erro(translatableError('err.engine_timeout', { what: oque }));
      }, ms);
      this.ouvintes.add(ouvir);
      this.aoFalhar.add(falhar);
    });
  }

  /** Sends "uci" and reads the name, author and options until "uciok". */
  async present(ms = 10_000): Promise<EngineIdentity> {
    const espera = this.wait((l) => l.trim() === 'uciok', ms, msg('err.wait.uciok'));
    this.send('uci');
    const linhas = await espera;
    const identidade: EngineIdentity = { name: '', options: [] };
    for (const l of linhas) {
      const nome = /^id name (.+)$/.exec(l);
      if (nome) identidade.name = nome[1]!.trim();
      const autor = /^id author (.+)$/.exec(l);
      if (autor) identidade.author = autor[1]!.trim();
      const opcao = parseOption(l);
      if (opcao) identidade.options.push(opcao);
    }
    if (!identidade.name) throw translatableError('err.engine_noname');
    return identidade;
  }

  async setOption(nome: string, valor: string): Promise<void> {
    this.send(`setoption name ${nome} value ${valor}`);
  }

  /** Waits for the engine to be ready (Lc0 loads the neural network here, which is why the timeout is long). */
  async ready(ms = 90_000): Promise<void> {
    const espera = this.wait((l) => l.trim() === 'readyok', ms, msg('err.wait.readyok'));
    this.send('isready');
    await espera;
  }

  async analyze(
    posicao: { fen?: string; moves?: string[] },
    limite: GoLimit,
    aoInfo?: (info: UciInfo) => void,
    ms = 180_000,
  ): Promise<GoResult> {
    const base = posicao.fen ? `fen ${posicao.fen}` : 'startpos';
    this.send(`position ${base}${posicao.moves?.length ? ` moves ${posicao.moves.join(' ')}` : ''}`);

    const partes = ['go'];
    if (limite.depth) partes.push('depth', String(limite.depth));
    if (limite.nodes) partes.push('nodes', String(limite.nodes));
    if (limite.movetimeMs) partes.push('movetime', String(limite.movetimeMs));
    if (partes.length === 1) partes.push('depth', '12');

    const porLinha = new Map<number, UciInfo>();
    const aoLinha = (l: string) => {
      const info = parseInfo(l);
      if (!info) return;
      aoInfo?.(info);
      if (info.cp !== undefined || info.mate !== undefined) porLinha.set(info.multipv ?? 1, info);
    };
    const espera = this.wait((l) => l.startsWith('bestmove'), ms, msg('err.wait.bestmove'), aoLinha);
    this.send(partes.join(' '));
    let linhas: string[];
    try {
      linhas = await espera;
    } catch (e) {
      this.send('stop');
      throw e;
    }
    const final = linhas[linhas.length - 1] ?? '';
    const melhor = /^bestmove\s+(\S+)/.exec(final)?.[1] ?? '(none)';
    const linhasOrdenadas = [...porLinha.entries()].sort((a, b) => a[0] - b[0]).map(([, info]) => info);
    return { best: melhor, info: porLinha.get(1) ?? {}, lines: linhasOrdenadas };
  }

  /** One node of a neural network: returns every line, which with Lc0's VerboseMoveStats carries each move's chance. */
  async moveStats(fen: string, moves: string[], ms = 90_000): Promise<string[]> {
    this.send(`position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
    const espera = this.wait((l) => l.startsWith('bestmove'), ms, msg('err.wait.bestmove'));
    this.send('go nodes 1');
    return espera;
  }

  async finish(): Promise<void> {
    if (!this.falha) {
      this.send('quit');
      const matar = setTimeout(() => this.proc.kill(), 1500);
      await this.saiu;
      clearTimeout(matar);
    }
  }
}
