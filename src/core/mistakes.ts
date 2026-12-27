import { Chess, type Move } from './chess';
import { msg, type Msg } from './i18n';
import { loses } from './threat';

/**
 * The kind of a serious mistake, discovered from the opponent's reply. It is the "real label": instead of the user
 * typing it, the program says what they did not see (an undefended piece, a check, a mate...). The names are those of
 * the 9 ChessLog labels, so the suggestions fit the homework.
 */

export type ErrorKey = 'loose_piece' | 'tactic' | 'mate' | 'positional';

export interface MistakeType {
  key: ErrorKey;
  /**
   * name of one of the ChessLog labels. It is the identifier stored in the annotations (that is why it stays in
   * Portuguese, as in the ChessLog backup), not a text to show translated.
   */
  tag: string;
  /** what happened, in one sentence (the UI translates with `dizer`) */
  reason: Msg;
}

export interface ErrorEntry {
  /** position before the move that was the mistake */
  fenBefore: string;
  /** o lance jogado (UCI) */
  played: string;
  /** the opponent's reply (UCI): the engine's best, if there is an analysis, or the one actually played */
  answer?: string;
  /** move number in the game (decides the phase when there is no tactic) */
  number: number;
  /** if after the move the opponent got a mate: in how many moves */
  mateAgainst?: number;
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/**
 * Was the captured piece already hanging before the move, and left there? Only then is it an ignored threat. Not when
 * the move took something worth at least as much: that is a trade, not something overlooked.
 */
function ignoredThreat(fenBefore: string, mine: Move, reply: Move): boolean {
  const before = new Chess(fenBefore);
  const piece = before.get(reply.to);
  // the same piece stood there before (it was not the one just moved, nor a pawn taken en passant)
  if (!piece || piece.color !== mine.color || piece.type !== reply.captured || mine.to === reply.to) return false;
  if (mine.captured && VALUE[mine.captured]! >= VALUE[piece.type]!) return false;
  return loses(before, reply.to);
}

const move = (x: Chess, uci: string) => x.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export function classifyMistake(e: ErrorEntry): MistakeType | undefined {
  const x = new Chess(e.fenBefore);
  let mine: Move;
  try {
    mine = move(x, e.played);
  } catch {
    return undefined;
  }

  if (e.mateAgainst !== undefined && e.mateAgainst > 0) {
    return { key: 'mate', tag: 'Segurança do rei', reason: msg('error.mate', { n: e.mateAgainst }) };
  }

  if (e.answer) {
    try {
      const r = move(x, e.answer);
      if (r.captured) {
        const alvo = { piece: r.captured, square: r.to };
        // after the capture it is my turn: if I can recapture on the same square, it was not a free piece
        const recapturo = x.moves({ verbose: true }).some((m) => m.to === r.to && Boolean(m.captured));
        // same category either way; the sentence says so when the piece was already attacked before the move
        const ignored = ignoredThreat(e.fenBefore, mine, r);
        return recapturo
          ? { key: 'tactic', tag: 'Tática permitida', reason: msg(ignored ? 'error.ignored_threat' : 'error.tactic_capture', alvo) }
          : { key: 'loose_piece', tag: 'Peças soltas', reason: msg(ignored ? 'error.ignored_threat' : 'error.loose_piece', alvo) };
      }
      if (r.san.includes('+')) {
        return { key: 'tactic', tag: 'Tática permitida', reason: msg('error.tactic_check', { san: r.san }) };
      }
    } catch {
      // a reply that does not apply to this position: it stays a positional mistake
    }
  }

  const etiqueta = e.number <= 10 ? 'Teoria de abertura' : e.number <= 30 ? 'Estratégia de meio-jogo' : 'Estratégia para o final do jogo';
  return { key: 'positional', tag: etiqueta, reason: msg('error.positional') };
}
