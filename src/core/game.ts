import type { Chess } from 'chess.js';
import type { EngineFamily } from './engines';
import type { GoLimit } from './uci';

/**
 * Logic for playing against an engine that depends on neither Electron nor processes (used by the UI and by the
 * tests).
 */

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

/** Why the game ended. The UI translates it (`ui.play.end.<reason>`); the PGN stores the `termino` in English. */
export type EndReason = 'checkmate' | 'stalemate' | 'insufficient' | 'repetition' | 'fifty' | 'time' | 'resignation';

/** The text stored in the PGN's Termination header (English, like other sites do). */
const PGN_TERMINATION: Record<EndReason, string> = {
  checkmate: 'Checkmate',
  stalemate: 'Stalemate',
  insufficient: 'Insufficient material',
  repetition: 'Threefold repetition',
  fifty: 'Fifty-move rule',
  time: 'Time forfeit',
  resignation: 'Resignation',
};

export interface GameEnd {
  result: GameResult;
  reason: EndReason;
  ending: string;
}

export const endBy = (resultado: GameResult, motivo: EndReason): GameEnd => ({ result: resultado, reason: motivo, ending: PGN_TERMINATION[motivo] });

/** Detects the end of the game by the rules (mate, stalemate, material, repetition, 50 moves). */
export function gameEnd(x: Chess): GameEnd | null {
  if (x.isCheckmate()) return endBy(x.turn() === 'w' ? '0-1' : '1-0', 'checkmate');
  if (x.isStalemate()) return endBy('1/2-1/2', 'stalemate');
  if (x.isInsufficientMaterial()) return endBy('1/2-1/2', 'insufficient');
  if (x.isThreefoldRepetition()) return endBy('1/2-1/2', 'repetition');
  if (x.isDrawByFiftyMoves()) return endBy('1/2-1/2', 'fifty');
  return null;
}

export interface TimeControl {
  baseSec: number;
  incrementSec: number;
}

/** "10+6" -> 10 minutes + 6 s per move; "sem" or empty -> no clock. */
export function parseTimeControl(texto: string): TimeControl | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*\+\s*(\d+)$/.exec(texto.trim());
  if (!m) return null;
  return { baseSec: Math.round(Number(m[1]!.replace(',', '.')) * 60), incrementSec: Number(m[2]) };
}

/** 9:58, or 0:07.4 when less than 10 seconds remain. */
export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  if (total < 10_000) return `0:0${(total / 1000).toFixed(1)}`;
  const s = Math.floor(total / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Format of [%clk] in Lichess PGNs: h:mm:ss. */
export function pgnClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** How the engine plays: Maia with 1 node (human level), Lc0 with few nodes, the others by time. */
export function gameLimit(familia: EngineFamily): GoLimit {
  if (familia === 'maia') return { nodes: 1 };
  if (familia === 'lc0') return { nodes: 400 };
  return { movetimeMs: 700 };
}

/** The same way Lucas Chess records Maia ("Maia-1600"), so the opponent filters group everything together. */
export function pgnName(nome: string, familia: EngineFamily): string {
  return familia === 'maia' ? nome.replace(/\s+/g, '-') : nome;
}

export function maiaElo(nome: string): string | undefined {
  return /\b(\d{4})\b/.exec(nome)?.[1];
}

export interface PlayedMove {
  san: string;
  /** time left to the player who moved, after the move (only with a clock) */
  clockMs?: number;
}

export interface PlayedGameData {
  /** starting position when it is not the initial one (playing from a position of another game) */
  initialFen?: string;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  date: Date;
  timeControl: TimeControl | null;
  moves: PlayedMove[];
  result: GameResult;
  ending: string;
}

const quotes = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

function pgnDate(d: Date): string {
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${dois(d.getMonth() + 1)}.${dois(d.getDate())}`;
}

/** Builds the PGN of the game played, with each move's time in [%clk] when there was a clock. */
export function buildPgn(d: PlayedGameData): string {
  const cab: [string, string][] = [
    ['Event', d.initialFen ? 'Game against an engine (from a position)' : 'Game against an engine'],
    ['Site', 'BlunderFind'],
    ['Date', pgnDate(d.date)],
    ['Round', '-'],
    ['White', d.white],
    ['Black', d.black],
    ['Result', d.result],
  ];
  if (d.whiteElo) cab.push(['WhiteElo', d.whiteElo]);
  if (d.blackElo) cab.push(['BlackElo', d.blackElo]);
  if (d.timeControl) cab.push(['TimeControl', `${d.timeControl.baseSec}+${d.timeControl.incrementSec}`]);
  cab.push(['Termination', d.ending]);
  if (d.initialFen) cab.push(['SetUp', '1'], ['FEN', d.initialFen]);

  // move numbering: follows the starting position (it may start with Black, on any move)
  const campos = (d.initialFen ?? '').split(' ');
  const brancasComecam = campos[1] !== 'b';
  const primeiroNumero = d.initialFen ? Number(campos[5]) || 1 : 1;

  const partes: string[] = [];
  let comentarioAntes = false;
  d.moves.forEach((l, i) => {
    const brancas = (i % 2 === 0) === brancasComecam;
    const num = primeiroNumero + Math.floor((i + (brancasComecam ? 0 : 1)) / 2);
    if (brancas) partes.push(`${num}. ${l.san}`);
    else partes.push(comentarioAntes || i === 0 ? `${num}... ${l.san}` : l.san);
    comentarioAntes = l.clockMs !== undefined;
    if (comentarioAntes) partes.push(`{ [%clk ${pgnClock(l.clockMs!)}] }`);
  });
  partes.push(d.result);

  return `${cab.map(([k, v]) => `[${k} "${quotes(v)}"]`).join('\n')}\n\n${partes.join(' ')}\n`;
}
