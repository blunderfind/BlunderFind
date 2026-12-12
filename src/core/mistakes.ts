import { Chess } from 'chess.js';
import { msg, type Msg } from './i18n';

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

const move = (x: Chess, uci: string) => x.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export function classifyMistake(e: ErrorEntry): MistakeType | undefined {
  const x = new Chess(e.fenBefore);
  try {
    move(x, e.played);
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
        return recapturo
          ? { key: 'tactic', tag: 'Tática permitida', reason: msg('error.tactic_capture', alvo) }
          : { key: 'loose_piece', tag: 'Peças soltas', reason: msg('error.loose_piece', alvo) };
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
