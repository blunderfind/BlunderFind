import { translatableError } from './i18n';
import { Chess } from 'chess.js';
import { createHash } from 'node:crypto';

export type Origin = 'lichess' | 'chesscom' | 'lucas' | 'blunderfind' | 'other';

export interface Game {
  id: string;
  pgn: string;
  white: string;
  black: string;
  date: string;
  result: string;
  /** number of half-moves (plies) */
  plies: number;
  /** quantos meios-lances trazem [%eval ...] no PGN */
  evals: number;
  origin: Origin;
  /** started from a position of another game (variation / training), not from the initial position */
  fromFen: boolean;
  headers: Record<string, string>;
}

export interface ImportFailure {
  /** position of the game within the text (starts at 1) */
  index: number;
  reason: string;
}

const isTag = (linha: string) => /^\[[A-Za-z0-9_]+\s+".*"\]$/.test(linha);

/**
 * Splits a text with several games. A new game starts when a header line ([Tag "value"]) appears after move text has
 * already appeared.
 */
export function splitPgn(texto: string): string[] {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/);
  const jogos: string[] = [];
  let current: string[] = [];
  let viuLances = false;

  const close = () => {
    const corpo = current.join('\n').trim();
    if (corpo) jogos.push(corpo);
    current = [];
    viuLances = false;
  };

  for (const linha of linhas) {
    const t = linha.trim();
    if (isTag(t)) {
      if (viuLances) close();
    } else if (t !== '') {
      viuLances = true;
    }
    current.push(linha);
  }
  close();
  return jogos;
}

function originOf(cab: Record<string, string>, pgn: string): Origin {
  const onde = `${cab['Site'] ?? ''} ${cab['Link'] ?? ''}`;
  if (/manoale chess|blunderfind/i.test(onde)) return 'blunderfind';
  if (/lichess\.org/i.test(onde)) return 'lichess';
  if (/chess\.com/i.test(onde)) return 'chesscom';
  if (/\[Annotator\s+"Lucas/.test(pgn) || /Lucas Chess/i.test(onde)) return 'lucas';
  return 'other';
}

const TAG = /^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/;

/**
 * Separates headers and moves on its own. chess.js's parser trips on custom tags (common in real PGNs), so it only
 * receives the moves.
 */
export function splitHeaders(pgn: string): { header: Record<string, string>; moves: string } {
  const cab: Record<string, string> = {};
  const lances: string[] = [];
  for (const linha of pgn.split(/\r?\n/)) {
    if (linha.trim() === '') continue;
    const m = TAG.exec(linha.trim());
    if (m && lances.length === 0) cab[m[1]!] = m[2]!.replace(/\\(["\\])/g, '$1');
    else lances.push(linha);
  }
  return { header: cab, moves: lances.join('\n').trim() };
}

/**
 * The moves without comments, variations and symbols (!, ?, $n), only for chess.js to read. It refuses, for example,
 * two consecutive comments ("{ [%clk 0:09:58] } { B32 Sicilian Defense: Open }"), which Lichess writes when the
 * export includes the opening. The stored PGN keeps everything; this is only used to discover the moves.
 */
export function movesWithoutComments(texto: string): string {
  let saida = '';
  let i = 0;
  const n = texto.length;
  while (i < n) {
    const c = texto[i]!;
    if (c === '{') {
      const fim = texto.indexOf('}', i + 1);
      i = fim < 0 ? n : fim + 1;
      saida += ' ';
    } else if (c === ';') {
      const fim = texto.indexOf('\n', i);
      i = fim < 0 ? n : fim + 1;
      saida += ' ';
    } else if (c === '(') {
      let nivel = 1;
      i++;
      while (i < n && nivel > 0) {
        const d = texto[i]!;
        if (d === '{') {
          const fim = texto.indexOf('}', i + 1);
          i = fim < 0 ? n : fim + 1;
          continue;
        }
        if (d === '(') nivel++;
        else if (d === ')') nivel--;
        i++;
      }
      saida += ' ';
    } else if (c === '$') {
      i++;
      while (i < n && /\d/.test(texto[i]!)) i++;
      saida += ' ';
    } else {
      saida += c;
      i++;
    }
  }
  return saida.replace(/[!?]+/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * How many half-moves the game has, counted in the text (cheap: it does not decode the moves or check they are
 * legal).
 */
export function countMoves(pgn: string): number {
  const { moves: lances } = splitHeaders(pgn);
  return movesWithoutComments(lances)
    .replace(/\d+\.+/g, ' ')
    .split(/\s+/)
    .filter((t) => t !== '' && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).length;
}

function friendlyError(e: unknown): Error {
  const msg = e instanceof Error ? (e.message.split('\n')[0] ?? 'erro') : 'erro';
  if (/^Expected /.test(msg)) return translatableError('err.pgn_format');
  if (/^Invalid move/i.test(msg)) return translatableError('err.pgn_illegal', { move: msg.replace(/^Invalid move in PGN:\s*/i, '') });
  return new Error(msg);
}

/** Reads a single game. Throws if the PGN is invalid (illegal move, etc.). */
/** The version of the game identifier formula. Libraries saved with an older version are fixed on opening. */
export const IDS_VERSION = 2;

export function readGame(pgn: string): Game {
  const { header: cab, moves: lances } = splitHeaders(pgn);
  const variante = cab['Variant'];
  if (variante && !/^(standard|from position)$/i.test(variante.trim())) {
    throw translatableError('err.variant', { name: variante });
  }

  // only FEN/SetUp matter to chess.js (games that start from a position)
  const inicio = cab['FEN'] ? `[SetUp "1"]\n[FEN "${cab['FEN']}"]\n\n` : '';
  const xadrez = new Chess();
  try {
    xadrez.loadPgn(inicio + movesWithoutComments(lances));
  } catch (e) {
    throw friendlyError(e);
  }
  const historico = xadrez.history();
  if (historico.length === 0) throw translatableError('err.no_moves');

  // If this formula changes, add 1 to VERSAO_IDS: on the next opening the library fixes itself (see
  // Biblioteca.corrigirIds).
  const chave = [
    cab['White'], cab['Black'], cab['Date'], cab['UTCDate'], cab['UTCTime'], cab['Time'],
    cab['Link'] ?? cab['Site'], cab['Result'], cab['FEN'], historico.join(' '),
  ].join('|');

  return {
    id: createHash('sha1').update(chave).digest('hex').slice(0, 16),
    pgn,
    white: cab['White'] || '?',
    black: cab['Black'] || '?',
    date: cab['UTCDate'] ?? cab['Date'] ?? '????.??.??',
    result: cab['Result'] ?? '*',
    plies: historico.length,
    evals: (pgn.match(/\[%eval\s/g) ?? []).length,
    origin: originOf(cab, pgn),
    fromFen: Boolean(cab['FEN']),
    headers: cab,
  };
}

/** Reads all the games in a text; the invalid ones go to `falhas` instead of bringing the import down. */
export function readGames(texto: string): { games: Game[]; failures: ImportFailure[] } {
  const games: Game[] = [];
  const failures: ImportFailure[] = [];
  splitPgn(texto).forEach((pgn, i) => {
    try {
      games.push(readGame(pgn));
    } catch (e) {
      failures.push({ index: i + 1, reason: e instanceof Error ? (e.message.split('\n')[0] ?? 'erro') : 'erro' });
    }
  });
  return { games: games, failures: failures };
}

/** The header lines of a PGN end at the first line that is neither a tag nor blank. */
const quote = (valor: string): string => valor.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/**
 * The same PGN with some header values changed (or added). The moves stay as they are. An empty value keeps the header,
 * blank: a game never loses its White/Black/Event lines.
 */
export function withHeaders(pgn: string, edits: Record<string, string>): string {
  const linhas = pgn.split(/\r?\n/);
  let fim = 0; // index after the last header line
  for (let i = 0; i < linhas.length; i++) {
    const t = linhas[i]!.trim();
    if (isTag(t)) fim = i + 1;
    else if (t !== '') break;
  }
  for (const [chave, valor] of Object.entries(edits)) {
    if (!/^[A-Za-z0-9_]+$/.test(chave)) continue;
    const nova = `[${chave} "${quote(valor)}"]`;
    const i = linhas.findIndex((l, k) => k < fim && new RegExp(`^\\[${chave}\\s`).test(l.trim()));
    if (i >= 0) linhas[i] = nova;
    else {
      linhas.splice(fim, 0, nova);
      fim++;
    }
  }
  // headers and moves are separated by a blank line
  if (fim < linhas.length && linhas[fim]!.trim() !== '') linhas.splice(fim, 0, '');
  return linhas.join('\n');
}
