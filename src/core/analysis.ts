import { Chess } from './chess';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  whiteEvaluation, evaluationForSide, classify, missedMateIn, moveLoss,
  type AnalyzedPosition, type AnalysisLine,
} from './evaluation';
import { criticalForDeepening } from './deep';
import type { DeepMove, GameDetail } from './gameDetail';
import { msg, type TextKey, type Msg } from './i18n';
import { positionChange } from './questions';
import { openConfigured, type EngineConfig } from './engines';
import type { GoLimit, UciEngine } from './uci';

// the pure rules live in evaluation.ts (the UI uses them too); re-exported here for compatibility
export {
  LOSS_LIMITS, CEILING, DECIDED, whiteEvaluation, classify, missedMateIn, moveLoss, points, pointsAfter,
  type AnalysisLine, type AnalyzedPosition,
} from './evaluation';
import { fromLegacy } from './legacyKeys';

/** The position before and after one move, analyzed again with a deeper search (key of `deep` = the move's ply). */
export interface DeepCheck {
  depth: number;
  before: AnalyzedPosition;
  after: AnalyzedPosition;
}

export interface SavedAnalysis {
  version: 1;
  engineId: string;
  engineName: string;
  limit: GoLimit;
  multipv: number;
  createdAt: string;
  /** [0] = starting position; [i] = after move i */
  positions: AnalyzedPosition[];
  /** deeper readings of the critical moves, kept apart so the first reading stays as it was */
  deep?: Record<string, DeepCheck>;
}

export interface AnalysisOptions {
  limit: GoLimit;
  multipv: number;
  /** engine options for this analysis only (for example Threads when several games run together) */
  options?: Record<string, string>;
}

const CLASS_KEY: Record<number, TextKey> = { 6: 'comment.inaccuracy', 2: 'comment.mistake', 4: 'comment.blunder' };

function sanDe(fen: string, uci: string): string | undefined {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return undefined;
  }
}

function describeLimit(l: GoLimit): Msg {
  if (l.depth) return msg('limit.depth', { n: l.depth });
  if (l.nodes) return msg('limit.nodes', { n: l.nodes });
  if (l.movetimeMs) return msg('limit.time', { n: l.movetimeMs });
  return msg('limit.default');
}

/** Fills the game with evaluations, symbols and comments coming from the app's analysis (replaces the PGN's). */
export function applyAnalysis(d: GameDetail, a: SavedAnalysis): GameDetail {
  const lances = d.moves.map((l, i) => {
    const antes = a.positions[i];
    const depois = a.positions[i + 1];
    if (!antes || !depois) return { ...l, evaluation: undefined, comment: undefined, appComment: undefined, nags: [] };

    const fenAntes = i === 0 ? d.initialFen : d.moves[i - 1]!.fen;
    const vezDasBrancasDepois = l.fen.split(' ')[1] === 'w';
    const vezDasBrancasAntes = fenAntes.split(' ')[1] === 'w';
    const avaliacao = whiteEvaluation(depois, vezDasBrancasDepois);
    const evalBefore = whiteEvaluation(antes, vezDasBrancasAntes);
    const loss = moveLoss(antes, depois, l.uci);
    const missedMate = missedMateIn(antes, depois, l.uci);
    const rank = antes.lines.findIndex((x) => x.uci === l.uci) + 1 || undefined;
    const melhorUci = antes.lines[0]?.uci;
    const best = melhorUci && melhorUci !== l.uci ? sanDe(fenAntes, melhorUci) : undefined;
    const alternatives = antes.lines.flatMap((x) => {
      const san = sanDe(fenAntes, x.uci);
      return san ? [{ uci: x.uci, san, cp: x.cp, mate: x.mate }] : [];
    });

    const nag = classify(loss);
    let comentarioApp: Msg[] | undefined;
    if (missedMate !== undefined) {
      comentarioApp = [
        best
          ? msg('comment.missed_mate_best', { n: missedMate, best: best, san: l.san })
          : msg('comment.missed_mate', { n: missedMate, san: l.san }),
      ];
    } else if (nag) {
      // evaluations become words from the point of view of the player who moved ("you were better and ended up
      // worse")
      comentarioApp = [
        msg(CLASS_KEY[nag]!, {
          san: l.san,
          change: positionChange(evaluationForSide(evalBefore, vezDasBrancasAntes), evaluationForSide(avaliacao, vezDasBrancasAntes), Math.abs(loss)),
        }),
      ];
      if (best) comentarioApp.push(msg('comment.best_was', { best: best }));
    }
    const dp = a.deep?.[String(l.ply)];
    let deep: DeepMove | undefined;
    if (dp) {
      const melhorDeep = dp.before.lines[0]?.uci;
      deep = {
        depth: dp.depth,
        evalBefore: whiteEvaluation(dp.before, vezDasBrancasAntes),
        evalAfter: whiteEvaluation(dp.after, vezDasBrancasDepois),
        loss: moveLoss(dp.before, dp.after, l.uci),
        best: melhorDeep && melhorDeep !== l.uci ? sanDe(fenAntes, melhorDeep) : undefined,
        missedMate: missedMateIn(dp.before, dp.after, l.uci),
      };
    }
    const melhorUciDiferente = best ? melhorUci : undefined;
    const refutationUci = depois.terminal ? undefined : depois.lines[0]?.uci;
    return { ...l, evaluation: avaliacao, evalBefore: evalBefore, loss: loss, missedMate: missedMate, rank: rank, alternatives: alternatives, best: best, deep: deep, bestUci: melhorUciDiferente, refutationUci: refutationUci, nags: nag ? [nag] : [], comment: undefined, appComment: comentarioApp };
  });
  return {
    ...d,
    moves: lances,
    evaluationSource: 'analise',
    analysis: { engine: a.engineName, limit: describeLimit(a.limit), multipv: a.multipv },
  };
}

async function analyzeFen(motor: UciEngine, fen: string, limite: GoLimit): Promise<AnalyzedPosition> {
  const xadrez = new Chess(fen);
  if (xadrez.isCheckmate()) return { lines: [], terminal: 'mate' };
  if (xadrez.isStalemate()) return { lines: [], terminal: 'stalemate' };
  const r = await motor.analyze({ fen }, limite);
  const linhas: AnalysisLine[] = r.lines
    .map((info) => ({ uci: info.pv?.[0] ?? '', cp: info.cp, mate: info.mate }))
    .filter((l) => l.uci);
  if (linhas.length === 0 && r.best !== '(none)') linhas.push({ uci: r.best, cp: 0 });
  return { lines: linhas, depth: r.info.depth };
}

/** What comes after a move I chose: the opponent's best reply and my best moves there. */
export interface Continuation {
  /** absent when my move already ended the game */
  reply?: { uci: string; san: string };
  /** the position after the reply, with me to move */
  fen?: string;
  /** empty when the reply ended the game */
  alternatives: { uci: string; san: string; cp?: number; mate?: number }[];
}

/** Searches the two positions that follow a move, for training the calculation one step further. */
export async function continueLine(cfg: EngineConfig, fen: string, move: string, op: AnalysisOptions): Promise<Continuation> {
  const chess = new Chess(fen);
  const play = (uci: string) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  play(move); // throws if the move is not legal there
  if (chess.isGameOver()) return { alternatives: [] };
  const { engine, identidade } = await openConfigured(cfg, op.options);
  try {
    if (identidade.options.some((o) => o.name === 'MultiPV')) {
      await engine.setOption('MultiPV', String(op.multipv));
      await engine.ready();
    }
    const answer = (await analyzeFen(engine, chess.fen(), op.limit)).lines[0]?.uci;
    if (!answer) return { alternatives: [] };
    const reply = { uci: answer, san: play(answer).san };
    const after = chess.fen();
    const lines = (await analyzeFen(engine, after, op.limit)).lines;
    const alternatives = lines.flatMap((x) => {
      const san = sanDe(after, x.uci);
      return san ? [{ uci: x.uci, san, cp: x.cp, mate: x.mate }] : [];
    });
    return { reply, fen: after, alternatives };
  } finally {
    await engine.finish().catch(() => undefined);
  }
}

/** The moves that follow a position by force, and where they leave the board. */
export interface ForcingLine {
  moves: string[];
  fen: string;
}

const MAX_LINE = 8;

/**
 * The part of the engine's line worth showing: the first move and everything until the captures and checks stop (at least
 * the reply too). After that the line is one possibility among many, and would only confuse.
 */
export function forcingPart(fen: string, pv: string[]): ForcingLine {
  const chess = new Chess(fen);
  const moves: string[] = [];
  for (const uci of pv.slice(0, MAX_LINE)) {
    let move;
    try {
      move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    const forcing = Boolean(move.captured) || move.san.includes('+') || move.san.includes('#');
    if (moves.length >= 2 && !forcing) {
      chess.undo();
      break;
    }
    moves.push(move.san);
  }
  return { moves, fen: chess.fen() };
}

/** A move and what the engine expects after it, as far as it is forced. */
export async function engineLine(cfg: EngineConfig, fen: string, move: string, op: AnalysisOptions): Promise<ForcingLine> {
  const chess = new Chess(fen);
  chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] }); // throws if it is not legal there
  if (chess.isGameOver()) return forcingPart(fen, [move]);
  const { engine } = await openConfigured(cfg, op.options);
  try {
    const r = await engine.analyze({ fen: chess.fen() }, op.limit);
    return forcingPart(fen, [move, ...(r.lines[0]?.pv ?? [])]);
  } finally {
    await engine.finish().catch(() => undefined);
  }
}

/** Analyzes every position of the game (initial + after each move) with the chosen engine. */
export async function analyzeGame(
  cfg: EngineConfig,
  d: GameDetail,
  op: AnalysisOptions,
  aoProgresso?: (feito: number, total: number) => void,
  cancelado?: () => boolean,
): Promise<SavedAnalysis> {
  const total = d.moves.length + 1;
  const { engine: motor, identidade } = await openConfigured(cfg, op.options);
  try {
    if (identidade.options.some((o) => o.name === 'MultiPV')) {
      await motor.setOption('MultiPV', String(op.multipv));
      await motor.ready();
    }
    const posicoes: AnalyzedPosition[] = [];
    for (let i = 0; i < total; i++) {
      if (cancelado?.()) throw new Error('cancelado');
      const fen = i === 0 ? d.initialFen : d.moves[i - 1]!.fen;
      posicoes.push(await analyzeFen(motor, fen, op.limit));
      aoProgresso?.(i + 1, total);
    }
    return {
      version: 1,
      engineId: cfg.id,
      engineName: identidade.name,
      limit: op.limit,
      multipv: op.multipv,
      createdAt: new Date().toISOString(),
      positions: posicoes,
    };
  } finally {
    await motor.finish().catch(() => undefined);
  }
}

/**
 * Reads the critical moves of an analyzed game again with a deeper search. `d` is the game with the analysis already applied.
 * `aoSalvar` receives the analysis after each move, so a cancellation keeps what was already done.
 */
export async function deepenCritical(
  cfg: EngineConfig,
  d: GameDetail,
  a: SavedAnalysis,
  op: { depth: number; multipv: number; options?: Record<string, string> },
  aoProgresso?: (feito: number, total: number) => void,
  cancelado?: () => boolean,
  aoSalvar?: (parcial: SavedAnalysis) => void,
): Promise<SavedAnalysis> {
  const plies = criticalForDeepening(d);
  const total = plies.length * 2;
  if (plies.length === 0) return a;
  const { engine: motor, identidade } = await openConfigured(cfg, op.options);
  let atual: SavedAnalysis = { ...a, deep: { ...(a.deep ?? {}) } };
  try {
    if (identidade.options.some((o) => o.name === 'MultiPV')) {
      await motor.setOption('MultiPV', String(op.multipv));
      await motor.ready();
    }
    const limite: GoLimit = { depth: op.depth };
    let feito = 0;
    for (const ply of plies) {
      if (cancelado?.()) throw new Error('cancelado');
      const fenAntes = ply === 1 ? d.initialFen : d.moves[ply - 2]!.fen;
      const before = await analyzeFen(motor, fenAntes, limite);
      aoProgresso?.(++feito, total);
      if (cancelado?.()) throw new Error('cancelado');
      const after = await analyzeFen(motor, d.moves[ply - 1]!.fen, limite);
      aoProgresso?.(++feito, total);
      atual = { ...atual, deep: { ...atual.deep, [String(ply)]: { depth: op.depth, before, after } } };
      aoSalvar?.(atual);
    }
    return atual;
  } finally {
    await motor.finish().catch(() => undefined);
  }
}

/** One analysis per file, so the library does not become huge or slow to write. */
export class AnalysisStore {
  constructor(private readonly pasta?: string) {}

  private file(id: string): string | undefined {
    return this.pasta ? join(this.pasta, `${id.replace(/[^a-z0-9_-]/gi, '_')}.json`) : undefined;
  }

  get(id: string): SavedAnalysis | undefined {
    const f = this.file(id);
    if (!f || !existsSync(f)) return undefined;
    try {
      return fromLegacy<SavedAnalysis>(JSON.parse(readFileSync(f, 'utf8')));
    } catch {
      return undefined;
    }
  }

  save(id: string, a: SavedAnalysis): void {
    const f = this.file(id);
    if (!f || !this.pasta) return;
    mkdirSync(this.pasta, { recursive: true });
    writeFileSync(`${f}.tmp`, JSON.stringify(a), 'utf8');
    renameSync(`${f}.tmp`, f);
  }

  /**
   * Moves the analyses to the new ids (after `Biblioteca.corrigirIds`). If the new id already has an analysis, the
   * one there stays.
   */
  rename(mudou: Map<string, string>): number {
    let movidas = 0;
    for (const [de, para] of mudou) {
      const origem = this.file(de);
      const destino = this.file(para);
      if (!origem || !destino || !existsSync(origem)) continue;
      if (existsSync(destino)) unlinkSync(origem);
      else {
        renameSync(origem, destino);
        movidas++;
      }
    }
    return movidas;
  }

  /**
   * A stamp of the analysis file (it changes when the analysis is redone or deepened); undefined if the game has no
   * analysis.
   */
  stamp(id: string): string | undefined {
    const f = this.file(id);
    if (!f) return undefined;
    try {
      const s = statSync(f);
      return `${Math.round(s.mtimeMs)}-${s.size}`;
    } catch {
      return undefined;
    }
  }

  ids(): Set<string> {
    if (!this.pasta || !existsSync(this.pasta)) return new Set();
    return new Set(readdirSync(this.pasta).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)));
  }
}
