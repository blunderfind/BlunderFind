import { countMoves, splitPgn, splitHeaders } from './pgn';
import { monthOfDate, NO_PACE, type PreviewRecord } from './preview';

/** The records of a PGN text. `conhece` says whether a game (by its headers) is already in the library. */
export function readPreview(texto: string, conhece: (cab: Record<string, string>) => boolean = () => false): PreviewRecord[] {
  return splitPgn(texto).map((parte) => partRecord(parte, conhece));
}

export function partRecord(parte: string, conhece: (cab: Record<string, string>) => boolean = () => false): PreviewRecord {
  const { header: cab, moves: lances } = splitHeaders(parte);
  const controle = (cab['TimeControl'] ?? '').trim();
  return {
    timeControl: controle && controle !== '?' ? controle : NO_PACE,
    plyCount: countMoves(parte),
    month: monthOfDate(cab['UTCDate'] ?? cab['Date'] ?? ''),
    exists: conhece(cab),
    clock: parte.includes('[%clk'),
    study: Boolean(cab['FEN']) || /\(/.test(lances.replace(/\{[^}]*\}/g, '')),
  };
}
