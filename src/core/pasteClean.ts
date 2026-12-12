import { Chess } from 'chess.js';

export interface CleanedPaste {
  /** a standard PGN (headers + moves) that the importer reads without complaint */
  pgn: string;
  /** moves the text left ambiguous and the program had to choose ("Nd2 -> Nbd2"), to tell the user */
  warnings: string[];
}

const RESULT = /^(1-0|0-1|1\/2-1\/2|\*)$/;
const HEADER_LINE = /^\[[A-Za-z0-9_]+\s+"/;
const MOVE_LINE = /^(\d+\.{1,3}\s*)?(O-O(-O)?|0-0(-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?[+#]?|1-0|0-1|1\/2-1\/2|\*)([+#!?]*)(\s|$)/;
/** A header at the start of a line, and whatever comes after it on the same line. */
const HEADER_AND_REST = /^(\[[A-Za-z0-9_]+\s+"[^"]*"\])\s*(.*)$/;
/** A position written alone, in FEN (the last two fields, the clocks, may be missing). */
const FEN_RE = /^\s*((?:[prnbqkPRNBQK1-8]{1,8}\/){7}[prnbqkPRNBQK1-8]{1,8})\s+([wb])\s+(-|[KQkq]{1,4})\s+(-|[a-h][36])(?:\s+(\d+)\s+(\d+))?\s*$/;
const SAN_PART = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBN]))?[+#!?]*$/;

/** Books and web pages write the moves with the chess pieces themselves (figurine notation): ♘f3, ♗xc6. */
const FIGURINES: Record<string, string> = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♙': '', '♟': '' };

export function figurinesToLetters(texto: string): string {
  return texto.replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]️?/g, (c) => FIGURINES[c[0]!] ?? '');
}

/** Piece letters of Portuguese books and e-mails: Cavalo, Torre, Dama, Altar (bispo), Rei. */
const PT_PIECE: Record<string, string> = { C: 'N', T: 'R', D: 'Q', A: 'B', R: 'K' };
const PT_DETECT = /(^|[\s.])[CTDA]x?[a-h]?[1-8]?x?[a-h][1-8](?![a-z0-9])/;

/** True when the moves are written with Portuguese piece letters (C, T, D, A: only English letters never look like that). */
function portugueseLetters(linhas: string[]): boolean {
  return PT_DETECT.test(linhas.filter((l) => !l.trim().startsWith('[')).join(' '));
}

/**
 * A PGN pasted from an e-mail or a web page comes broken in many ways: smart quotes, header lines split in two, move
 * numbers without the dot ("12 Nf3"), loose "?" and "!", blank lines in the middle of the moves, a quoted reply and an
 * address after the last move, ambiguous moves. This reads what is there and writes it back as a standard PGN. It
 * returns undefined when there is no game in the text.
 */
export function cleanPastedPgn(texto: string): CleanedPaste | undefined {
  const text = figurinesToLetters(texto).replace(/[“”„‟″]/g, '"').replace(/ /g, ' ').replace(/^﻿/, '');
  const quebradas = text.split(/\r?\n/).map((l) => (/^\s*[A-Z][A-Za-z0-9_]*\s+"[^"]*"\]\s*$/.test(l) ? `[${l.trim()}` : l));
  // a header followed by more text on the same line ('[FEN "..."] *') becomes the header and the rest
  const separadas = quebradas.flatMap((l) => {
    const partes: string[] = [];
    let resto = l.trim();
    for (let m = HEADER_AND_REST.exec(resto); m && m[2]; m = HEADER_AND_REST.exec(resto)) {
      partes.push(m[1]!);
      resto = m[2].trim();
    }
    partes.push(resto);
    return partes.length === 1 ? [l] : partes;
  });
  // a bare FEN line (a position, no header) becomes the SetUp and FEN headers
  const temFenCabecalho = separadas.some((l) => /^\[FEN\s/.test(l.trim()));
  const todas = separadas.flatMap((l) => {
    const f = temFenCabecalho ? null : FEN_RE.exec(l);
    return f ? ['[SetUp "1"]', `[FEN "${f[1]} ${f[2]} ${f[3]} ${f[4]} ${f[5] ?? '0'} ${f[6] ?? '1'}"]`] : [l];
  });

  // where the game starts: the first header, or else the first line that looks like moves
  let inicio = todas.findIndex((l) => HEADER_LINE.test(l.trim()));
  if (inicio < 0) inicio = todas.findIndex((l) => /^\s*1\s*\.{0,3}\s*[a-hKQRBNO]/.test(l) && MOVE_LINE.test(l.trim().replace(/^1\s+/, '1. ')));
  if (inicio < 0) return undefined;

  const pt = portugueseLetters(todas.slice(inicio));
  const linhas = todas.slice(inicio).map((l) => {
    let t = l.trim();
    if (t.startsWith('[')) return t;
    if (pt) {
      t = t
        .replace(/(^|[\s.])([CTDAR])(?=x?[a-h]?[1-8]?x?[a-h][1-8])/g, (_m, p: string, c: string) => p + PT_PIECE[c]!)
        .replace(/=([CTDA])/g, (_m, c: string) => `=${PT_PIECE[c]!}`);
    }
    return t.replace(/(^|\s)(\d+)\s+(?=[a-hKQRBNO0])/g, '$1$2. ');
  });

  const cabecalhos: string[] = [];
  let i = 0;
  while (i < linhas.length && (linhas[i] === '' || HEADER_LINE.test(linhas[i]!))) {
    if (linhas[i]) cabecalhos.push(linhas[i]!);
    i++;
  }

  // the moves go on across blank lines: they stop at another header, an address, or a line that is no longer chess
  const lances: string[] = [];
  let brancos = 0;
  for (let j = i; j < linhas.length; j++) {
    const l = linhas[j]!;
    if (l === '') {
      if (++brancos >= 2) break;
      continue;
    }
    brancos = 0;
    if (HEADER_LINE.test(l) || l.includes('@')) break;
    if (!MOVE_LINE.test(l) && !/^[{(]/.test(l)) break;
    lances.push(l);
  }
  const fen = /^\[FEN\s+"([^"]+)"\]$/.exec(cabecalhos.find((c) => /^\[FEN\s/.test(c)) ?? '')?.[1];
  // a position alone (SetUp + FEN, no moves) is a valid text: the viewer shows the position
  if (lances.length === 0 && !fen) return undefined;

  const corpo = lances
    .join(' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/(^|\s)[!?]+(?=\s|$)/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/\$\d+/g, ' ')
    // castling written with zeros, after the move numbers are gone ("10.0-0" is only "0-0" now)
    .replace(/(^|\s)0-0-0(?=[\s+#!?]|$)/g, '$1O-O-O')
    .replace(/(^|\s)0-0(?=[\s+#!?]|$)/g, '$1O-O');
  const fichas = corpo.split(/\s+/).filter(Boolean);

  let jogo: Chess;
  try {
    jogo = fen ? new Chess(fen) : new Chess();
  } catch {
    return undefined; // a FEN that is not a position
  }
  const avisos: string[] = [];
  let resultado = '*';
  for (const ficha of fichas) {
    if (RESULT.test(ficha)) {
      resultado = ficha;
      break;
    }
    let m = tryMove(jogo, ficha);
    if (!m) {
      const r = SAN_PART.exec(ficha);
      if (!r) return undefined;
      const base = jogo.moves({ verbose: true }).filter((mv) => mv.piece === (r[1] ? r[1].toLowerCase() : 'p') && mv.to === r[4] && (!r[5] || mv.promotion === r[5].toLowerCase()));
      let c = base.filter((mv) => (!r[2] || mv.from[0] === r[2]) && (!r[3] || mv.from[1] === r[3]));
      if (c.length === 0) c = base;
      if (c.length === 0) return undefined;
      if (c.length > 1) {
        // the text did not say which piece: take the one on the back rank, as the e-mail clients' players usually mean
        const fundo = c.filter((mv) => mv.from[1] === (mv.color === 'w' ? '1' : '8'));
        c = [(fundo.length ? fundo : c)[0]!];
        avisos.push(`${ficha} -> ${c[0]!.san}`);
      }
      m = jogo.move({ from: c[0]!.from, to: c[0]!.to, promotion: c[0]!.promotion });
    }
    if (!m) return undefined;
  }
  if (jogo.history().length === 0 && !fen) return undefined;

  // the headers as they came; the ones every game needs are added when missing
  const tem = (k: string) => cabecalhos.some((c) => c.startsWith(`[${k} `));
  const completos = [...cabecalhos];
  if (fen && !tem('SetUp')) completos.splice(Math.max(0, completos.findIndex((c) => c.startsWith('[FEN '))), 0, '[SetUp "1"]');
  for (const k of ['Black', 'White', 'Event']) if (!tem(k)) completos.unshift(`[${k} ""]`); // blank, so the game never comes without a header
  const resultadoCab = /^\[Result\s+"([^"]*)"\]$/.exec(cabecalhos.find((c) => /^\[Result\s/.test(c)) ?? '')?.[1];
  if (!resultadoCab) completos.push(`[Result "${resultado}"]`);

  const hist = jogo.history({ verbose: true });
  const primeiro = fen ? Number(fen.split(' ')[5] ?? 1) : 1;
  let numero = primeiro;
  const san: string[] = [];
  hist.forEach((mv, k) => {
    if (mv.color === 'w') san.push(`${numero}. ${mv.san}`);
    else san.push(k === 0 ? `${numero}... ${mv.san}` : mv.san);
    if (mv.color === 'b') numero++;
  });
  return { pgn: `${completos.join('\n')}\n\n${san.join(' ')} ${resultadoCab ?? resultado}`, warnings: avisos };
}

function tryMove(jogo: Chess, ficha: string): ReturnType<Chess['move']> | null {
  try {
    return jogo.move(ficha.replace(/[!?]+$/, ''));
  } catch {
    return null;
  }
}
