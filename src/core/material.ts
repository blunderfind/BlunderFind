/** Material on the board: captured pieces and the advantage in points, computed from the FEN. */

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q';

const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START: Record<PieceType, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
/** from the most valuable to the least, as the capture slots are shown */
const ORDER: PieceType[] = ['q', 'r', 'b', 'n', 'p'];

export interface Material {
  /** pieces White has captured (they are black pieces), from the most valuable to the least */
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  /** White's points minus Black's points (positive = White ahead) */
  difference: number;
}

type Contagem = Record<PieceType, number>;

const empty = (): Contagem => ({ p: 0, n: 0, b: 0, r: 0, q: 0 });

function contar(fen: string): { white: Contagem; black: Contagem } {
  const brancas = empty();
  const pretas = empty();
  for (const c of fen.split(' ')[0] ?? '') {
    const tipo = c.toLowerCase();
    if (tipo !== 'p' && tipo !== 'n' && tipo !== 'b' && tipo !== 'r' && tipo !== 'q') continue;
    (c === c.toUpperCase() ? brancas : pretas)[tipo]++;
  }
  return { white: brancas, black: pretas };
}

/** Pieces `de` is missing compared with the starting position that were captured (not promoted). */
function missing(de: Contagem): PieceType[] {
  // pieces beyond the initial ones (e.g. a second queen) came from promoted pawns, which were not captured
  const promovidas = ORDER.reduce((s, t) => s + Math.max(0, de[t] - START[t]), 0);
  const lista: PieceType[] = [];
  for (const t of ORDER) {
    let falta = Math.max(0, START[t] - de[t]);
    if (t === 'p') falta = Math.max(0, falta - promovidas);
    for (let i = 0; i < falta; i++) lista.push(t);
  }
  return lista;
}

const pointList = (c: Contagem) => ORDER.reduce((s, t) => s + c[t] * VALUE[t], 0);

export function materialFromFen(fen: string): Material {
  const { white: brancas, black: pretas } = contar(fen);
  return {
    capturedByWhite: missing(pretas),
    capturedByBlack: missing(brancas),
    difference: pointList(brancas) - pointList(pretas),
  };
}
