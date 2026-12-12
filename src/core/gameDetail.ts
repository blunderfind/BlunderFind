import { Chess } from 'chess.js';
import type { Annotation } from './annotations';
import { translatableError, type Msg } from './i18n';
import { splitHeaders } from './pgn';

/** Evaluation from White's point of view, as it comes in PGNs ([%eval 0.35] or [%eval #-3]). */
export interface Evaluation {
  cp?: number;
  mate?: number;
  /** the game ended in this position (mate given or stalemate) */
  end?: 'mate' | 'stalemate';
}

/** A deeper look at one move (only for the critical ones): the same move read again with a deeper search. */
export interface DeepMove {
  /** depth of the deeper search */
  depth: number;
  /** White's point of view, like `evaluation` and `evalBefore` */
  evalBefore: Evaluation;
  evalAfter: Evaluation;
  loss: number;
  /** the move the deeper search preferred (SAN), when different from the one played */
  best?: string;
  missedMate?: number;
}

export interface MoveDetail {
  /** 1 = first move of the game (or of the starting position) */
  ply: number;
  /** move number in the game, as in the PGN (10 in "10. Rg1"); follows the FEN's starting position */
  number: number;
  /** who moved (in games that start from a position, the first move may be Black's) */
  side: 'white' | 'black';
  san: string;
  uci: string;
  /** position after the move */
  fen: string;
  evaluation?: Evaluation;
  /** free-text comment, without the [%...] commands */
  comment?: string;
  /**
   * only with the app's own analysis: the comment the program writes (phrases still without a language; the UI
   * translates with dizer)
   */
  appComment?: Msg[];
  /** NAG symbols: 1 "!", 2 "?", 3 "!!", 4 "??", 5 "!?", 6 "?!" */
  nags: number[];
  /** time left to the player who moved, after the move, when the PGN has [%clk] */
  clockMs?: number;
  /** time spent on this move (previous clock - current clock + increment), when it can be computed */
  spentMs?: number;
  /** only with the app's own analysis: evaluation (White's point of view) of the position before the move */
  evalBefore?: Evaluation;
  /** only with the app's own analysis: there was a mate in N moves and the move let it slip */
  missedMate?: number;
  /** only with the app's own analysis: how much the move worsened the position, in centipawns (0 = it did not) */
  loss?: number;
  /** only with the app's own analysis: the move the engine preferred (SAN), when different from the one played */
  best?: string;
  /** the same move in UCI notation (e2e4), used to play on from it */
  bestUci?: string;
  /** only after "deepen critical moves": the deeper reading of this move */
  deep?: DeepMove;
  /** only with the app's own analysis: the opponent's best reply after this move (UCI), what they "did not see" */
  refutationUci?: string;
  /** only with the app's own analysis: where the move played ranks among the engine's best lines (1 = the best) */
  rank?: number;
  /**
   * only with the app's own analysis: the engine's best lines before the move, from the point of view of the player
   * who moved (the 1st is the best)
   */
  alternatives?: { uci: string; san: string; cp?: number; mate?: number }[];
}

export interface GameDetail {
  /** the user's labels, notes, Take Take Take, comments and marks (filled in by the main process) */
  annotation?: Annotation;
  headers: Record<string, string>;
  initialFen: string;
  moves: MoveDetail[];
  /**
   * How the game ended, when the PGN says so in the last comment (Lichess writes "White resigns.", "Black wins on time."
   * and so on in annotated exports): it is certain, unlike what can be guessed from the result.
   */
  declaredEnd?: 'resignation' | 'time' | 'abandonment' | 'mate';
  /** where the evaluations shown come from: the PGN, the app's analysis, or none */
  evaluationSource: 'pgn' | 'analise' | 'nenhuma';
  /** filled in when the source is the app's analysis */
  analysis?: { engine: string; limit: Msg; multipv: number };
}

interface Token {
  san: string;
  comment: string;
  nags: number[];
}

const SYMBOLS: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };
const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '*']);

/** Walks through the text of the moves: skips variations, attaches comments and symbols to the previous move. */
export function parseMoves(texto: string): Token[] {
  const lances: Token[] = [];
  const anexar = (c: string) => {
    const ultimo = lances[lances.length - 1];
    if (ultimo) ultimo.comment = ultimo.comment ? `${ultimo.comment} ${c.trim()}` : c.trim();
  };
  let i = 0;
  const n = texto.length;
  while (i < n) {
    const c = texto[i]!;
    if (/\s/.test(c)) {
      i++;
    } else if (c === '{') {
      const fim = texto.indexOf('}', i + 1);
      anexar(texto.slice(i + 1, fim < 0 ? n : fim));
      i = fim < 0 ? n : fim + 1;
    } else if (c === ';') {
      const fim = texto.indexOf('\n', i);
      anexar(texto.slice(i + 1, fim < 0 ? n : fim));
      i = fim < 0 ? n : fim + 1;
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
    } else if (c === '$') {
      let j = i + 1;
      while (j < n && /\d/.test(texto[j]!)) j++;
      const nag = Number(texto.slice(i + 1, j));
      const ultimo = lances[lances.length - 1];
      if (ultimo && Number.isFinite(nag)) ultimo.nags.push(nag);
      i = j;
    } else {
      let j = i;
      while (j < n && !/[\s{}();$]/.test(texto[j]!)) j++;
      let token = texto.slice(i, j);
      i = Math.max(j, i + 1);
      token = token.replace(/^\d+\.+/, '').replace(/^\.+/, '');
      if (!token || RESULTS.has(token)) continue;
      const m = /^(.*?)(!!|\?\?|!\?|\?!|!|\?)?$/.exec(token);
      const san = m?.[1] ?? token;
      if (!san) continue;
      const lance: Token = { san, comment: '', nags: [] };
      const simbolo = m?.[2] ? SYMBOLS[m[2]] : undefined;
      if (simbolo) lance.nags.push(simbolo);
      lances.push(lance);
    }
  }
  return lances;
}

const COMMAND_RE = /\[%[^\]]*\]/g;

/** [%clk 0:09:58] or [%clk 0:09:58.4] -> milliseconds */
function parseClock(comentario: string): number | undefined {
  const m = /\[%clk\s+(\d+):(\d{2}):(\d{2}(?:\.\d+)?)\]/.exec(comentario);
  return m ? Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000) : undefined;
}

/** "600+6" -> base 600 s, increment 6 s; "600" -> no increment; anything else -> unknown. */
function lerControle(texto?: string): { baseSec: number; incrementSec: number } | undefined {
  const m = /^(\d+)(?:\+(\d+))?$/.exec((texto ?? '').trim());
  return m ? { baseSec: Number(m[1]), incrementSec: Number(m[2] ?? 0) } : undefined;
}

function parseEvaluation(comentario: string): Evaluation | undefined {
  const m = /\[%eval\s+(#?)(-?\d+(?:\.\d+)?)\]/.exec(comentario);
  if (!m) return undefined;
  const valor = Number(m[2]);
  return m[1] ? { mate: valor } : { cp: Math.round(valor * 100) };
}

/**
 * Rebuilds the game move by move (with positions, evaluations and comments) to show on screen. `complemento` carries
 * data that came from outside and lives apart from the game (today: each move's clock); it only fills in what the PGN
 * lacks, and the stored game is never changed.
 */
/** Reads how the game ended from the last comment, in the words Lichess uses; undefined when it does not say. */
export function declaredEnd(comentario: string): GameDetail['declaredEnd'] {
  if (/\bresigns\b/i.test(comentario)) return 'resignation';
  if (/wins on time|out of time|time forfeit/i.test(comentario)) return 'time';
  if (/abandon|disconnect|leaves the game|forfeit/i.test(comentario)) return 'abandonment';
  if (/checkmate/i.test(comentario)) return 'mate';
  return undefined;
}

export function detailGame(pgn: string, complemento?: { clocks?: (string | null)[] }): GameDetail {
  const { header: cab, moves: texto } = splitHeaders(pgn);
  const fenInicial = cab['FEN'];
  const xadrez = fenInicial ? new Chess(fenInicial) : new Chess();
  const inicial = xadrez.fen();

  const lances: MoveDetail[] = [];
  let num = Number(inicial.split(' ')[5]) || 1;
  for (const [i, t] of parseMoves(texto).entries()) {
    const extra = complemento?.clocks?.[i];
    if (extra && !/\[%clk\s/.test(t.comment)) t.comment = `${t.comment} [%clk ${extra}]`.trim();
    let lance;
    try {
      lance = xadrez.move(t.san);
    } catch {
      throw translatableError('err.illegal_move', { san: t.san, plies: lances.length });
    }
    const limpo = t.comment.replace(COMMAND_RE, '').replace(/\s+/g, ' ').trim();
    let avaliacao = parseEvaluation(t.comment);
    // "#0" = the mate has already been given: whoever just moved won (the sign of zero does not say that)
    if (avaliacao?.mate === 0) avaliacao = { mate: lance.color === 'w' ? 1 : -1, end: 'mate' };
    lances.push({
      ply: lances.length + 1,
      number: num,
      side: lance.color === 'w' ? 'white' : 'black',
      san: lance.san,
      uci: lance.from + lance.to + (lance.promotion ?? ''),
      fen: xadrez.fen(),
      evaluation: avaliacao,
      clockMs: parseClock(t.comment),
      comment: limpo || undefined,
      nags: t.nags,
    });
    if (lance.color === 'b') num++;
  }

  // time spent on each move: the earlier clock (of the same player) - the current clock + increment
  const controle = lerControle(cab['TimeControl']);
  lances.forEach((l, i) => {
    if (l.clockMs === undefined) return;
    const anterior = i >= 2 ? lances[i - 2]?.clockMs : controle ? controle.baseSec * 1000 : undefined;
    if (anterior === undefined) return;
    l.spentMs = Math.max(0, anterior - l.clockMs + (controle?.incrementSec ?? 0) * 1000);
  });

  const temEval = lances.some((l) => l.evaluation);
  return { headers: cab, initialFen: inicial, moves: lances, evaluationSource: temEval ? 'pgn' : 'nenhuma', declaredEnd: declaredEnd(parseMoves(texto).at(-1)?.comment ?? '') };
}
