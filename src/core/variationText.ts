import type { Chess, Move } from 'chess.js';
import { figurinesToLetters } from './pasteClean';

/**
 * The text of a book's variation ("11 Nce4 does not work after 11...Nxe4 12 Nxe4 Bb6"), played from the position of
 * `game`. Copying text out of a PDF often turns the chess figures into signs of the font; the ones seen so far are
 * translated here (knight, bishop, queen, king). Words are skipped; the first move that is not legal in the position
 * stops the reading, and it is reported, never guessed.
 */
export interface VariationResult {
  /** the moves played, in order (the game passed in already has them played) */
  moves: Move[];
  /** the text of the first move that could not be played, when the reading stopped there */
  stoppedAt?: string;
}

const SAN_LIKE = /^(O-O(-O)?|0-0(-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?)[+#]?$/;
const SAN_PART = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBN]))?[+#!?]*$/;
/** what must come right after a translated figure: a file, a rank or an "x" */
const NEXT = '(?=[a-h1-8x])';

/** The signs a PDF font leaves where the figures were, followed by the square the figure moved to. */
function translateFont(texto: string): string {
  return texto
    .replace(new RegExp(String.raw`r;!i>\s*${NEXT}`, 'g'), 'K')
    .replace(new RegExp(String.raw`'i!f?\s*${NEXT}`, 'g'), 'Q')
    .replace(new RegExp(String.raw`ll:\\s*${NEXT}`, 'g'), 'N')
    .replace(new RegExp(String.raw`\.i\.\s*${NEXT}`, 'g'), 'B')
    .replace(new RegExp(String.raw`\.t\s*${NEXT}`, 'g'), 'B');
}

function play(game: Chess, ficha: string): Move | null {
  try {
    return (game.move as (m: string, o?: object) => Move | null)(ficha, { sloppy: true }) ?? null;
  } catch {
    return null;
  }
}

export function parseVariationText(texto: string, game: Chess): VariationResult {
  const limpo = translateFont(figurinesToLetters(texto).replace(/[“”„‟″]/g, '"').replace(/ /g, ' '));
  const moves: Move[] = [];
  for (const bruto of limpo.split(/\s+/)) {
    if (!bruto || /^\d+\.{0,3}$/.test(bruto) || /^\.{1,3}$/.test(bruto)) continue;
    const ficha = bruto.replace(/^\d+\.+/, '').replace(/[!?]+$/, '').replace(/[,;:.]+$/, '').replace(/[!?]+$/, '').replace(/^\(|\)$/g, '');
    const roque = ficha.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
    if (!SAN_LIKE.test(roque)) continue; // a word of the text
    let m = play(game, roque);
    if (!m) {
      const r = SAN_PART.exec(roque);
      if (r) {
        const base = game.moves({ verbose: true }).filter((mv) => mv.piece === (r[1] ? r[1].toLowerCase() : 'p') && mv.to === r[4] && (!r[5] || mv.promotion === r[5].toLowerCase()));
        let c = base.filter((mv) => (!r[2] || mv.from[0] === r[2]) && (!r[3] || mv.from[1] === r[3]));
        if (c.length === 0) c = base;
        if (c.length === 1) m = game.move({ from: c[0]!.from, to: c[0]!.to, promotion: c[0]!.promotion });
      }
    }
    if (!m) return { moves, stoppedAt: bruto };
    moves.push(m);
  }
  return { moves };
}
