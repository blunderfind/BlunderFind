/**
 * The rules of chess for the calculations, on top of chessops, with the few calls of chess.js the program uses (same
 * names, same results), so each file changes only its import. chess.js took most of the time of the profile.
 */
import type { PieceSymbol, Square } from 'chess.js';
import { bishopAttacks, kingAttacks, knightAttacks, pawnAttacks, rookAttacks } from 'chessops/attacks';
import { Board } from 'chessops/board';
import { Castles, Chess as Rules } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import type { Role, NormalMove } from 'chessops/types';
import { makeSquare, parseSquare, squareFile, squareRank } from 'chessops/util';

export type { PieceSymbol, Square };
export type Color = 'w' | 'b';

export interface Move {
  color: Color;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  san: string;
}

interface Piece {
  type: PieceSymbol;
  color: Color;
}

const LETTER: Record<Role, PieceSymbol> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const ROLE: Record<PieceSymbol, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const PROMOTIONS: Role[] = ['queen', 'rook', 'bishop', 'knight'];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** chess.js lists squares from a8 to h1, line by line. */
const reading = (a: number, b: number): number => squareRank(b) - squareRank(a) || squareFile(a) - squareFile(b);

export class Chess {
  private pos!: Rules;
  private past: Rules[] = [];

  constructor(fen: string = START) {
    this.load(fen);
  }

  load(fen: string, _options?: { skipValidation?: boolean }): void {
    const setup = parseFen(fen).unwrap();
    // positions chess.js accepts and chessops would refuse (a piece taken off the board, a check that cannot be) are
    // built by hand
    const built = Rules.fromSetup(setup);
    if (built.isOk) this.pos = built.value;
    else {
      const pos = Rules.default();
      pos.board = setup.board.clone();
      pos.turn = setup.turn;
      pos.castles = Castles.fromSetup(setup);
      pos.epSquare = setup.epSquare;
      pos.halfmoves = setup.halfmoves;
      pos.fullmoves = setup.fullmoves;
      this.pos = pos;
    }
    this.past = [];
  }

  fen(): string {
    return makeFen(this.pos.toSetup());
  }

  turn(): Color {
    return this.pos.turn === 'white' ? 'w' : 'b';
  }

  get(square: Square): Piece | undefined {
    const piece = this.pos.board.get(parseSquare(square)!);
    return piece && { type: LETTER[piece.role], color: piece.color === 'white' ? 'w' : 'b' };
  }

  board(): ({ square: Square; type: PieceSymbol; color: Color } | null)[][] {
    return Array.from({ length: 8 }, (_, line) =>
      Array.from({ length: 8 }, (_, file) => {
        const square = makeSquare((7 - line) * 8 + file);
        const piece = this.get(square);
        return piece ? { square, ...piece } : null;
      }),
    );
  }

  remove(square: Square): void {
    const board: Board = this.pos.board.clone();
    board.take(parseSquare(square)!);
    this.pos = this.pos.clone();
    this.pos.board = board;
  }

  attackers(square: Square, by: Color = this.turn()): Square[] {
    const to = parseSquare(square)!;
    const board = this.pos.board;
    const color = by === 'w' ? 'white' : 'black';
    const from = board[color].intersect(
      pawnAttacks(color === 'white' ? 'black' : 'white', to)
        .intersect(board.pawn)
        .union(knightAttacks(to).intersect(board.knight))
        .union(kingAttacks(to).intersect(board.king))
        .union(bishopAttacks(to, board.occupied).intersect(board.bishop.union(board.queen)))
        .union(rookAttacks(to, board.occupied).intersect(board.rook.union(board.queen))),
    );
    return [...from].sort(reading).map((s) => makeSquare(s));
  }

  isAttacked(square: Square, by: Color): boolean {
    return this.attackers(square, by).length > 0;
  }

  inCheck(): boolean {
    return this.pos.isCheck();
  }

  isCheck(): boolean {
    return this.pos.isCheck();
  }

  private hasMoves(): boolean {
    return this.pos.hasDests();
  }

  isCheckmate(): boolean {
    return this.pos.isCheck() && !this.hasMoves();
  }

  isStalemate(): boolean {
    return !this.pos.isCheck() && !this.hasMoves();
  }

  /** chess.js's rule: bare kings, a single minor piece, or bishops all on the same colour of square. */
  private bareBoard(): boolean {
    const b = this.pos.board;
    const extra = [...b.occupied.diff(b.king)];
    if (extra.length === 0) return true;
    if (extra.length === 1) return b.knight.has(extra[0]!) || b.bishop.has(extra[0]!);
    if (!extra.every((s) => b.bishop.has(s))) return false;
    return new Set(extra.map((s) => (squareFile(s) + squareRank(s)) % 2)).size === 1;
  }

  /** Repetition is not counted: the calculations build each position from its FEN. */
  isGameOver(): boolean {
    return !this.hasMoves() || this.pos.halfmoves >= 100 || this.bareBoard();
  }

  /** A move by its notation or by its two squares; throws when it is not legal, like chess.js. */
  move(input: string | { from: string; to: string; promotion?: string }): Move {
    let move: NormalMove | undefined;
    if (typeof input === 'string') {
      move = parseSan(this.pos, input) as NormalMove | undefined;
    } else {
      const from = parseSquare(input.from);
      let to = parseSquare(input.to);
      if (from !== undefined && to !== undefined) {
        const piece = this.pos.board.get(from);
        // chessops writes castling as "king takes rook"
        if (piece?.role === 'king' && Math.abs(squareFile(to) - squareFile(from)) === 2) to = to > from ? from + 3 : from - 4;
        const last = piece?.role === 'pawn' && (squareRank(to) === 0 || squareRank(to) === 7);
        const promotion = last && input.promotion ? ROLE[input.promotion as PieceSymbol] : undefined;
        const candidate: NormalMove = { from, to, promotion };
        if (Boolean(promotion) === Boolean(last) && this.pos.isLegal(candidate)) move = candidate;
      }
    }
    if (!move || !this.pos.isLegal(move)) throw new Error(`Invalid move: ${JSON.stringify(input)}`);
    this.past.push(this.pos.clone());
    const about = this.describe(move);
    return { ...about, san: makeSanAndPlay(this.pos, move) };
  }

  undo(): void {
    const before = this.past.pop();
    if (before) this.pos = before;
  }

  /** Everything about a legal move but its notation, read before it is played. */
  private describe(move: NormalMove): Omit<Move, 'san'> {
    const board = this.pos.board;
    const piece = board.get(move.from)!;
    const target = board.get(move.to);
    const castle = piece.role === 'king' && target?.color === piece.color;
    const to = castle ? (move.to > move.from ? move.from + 2 : move.from - 2) : move.to;
    const passant = piece.role === 'pawn' && !target && squareFile(move.from) !== squareFile(move.to);
    const captured = castle ? undefined : target ? LETTER[target.role] : passant ? 'p' : undefined;
    return {
      color: piece.color === 'white' ? 'w' : 'b',
      from: makeSquare(move.from),
      to: makeSquare(to),
      piece: LETTER[piece.role],
      ...(captured ? { captured } : {}),
      ...(move.promotion ? { promotion: LETTER[move.promotion] } : {}),
    };
  }

  /** The legal moves. The notation is only worked out when someone reads it. */
  moves(options: { verbose: true; square?: Square }): Move[] {
    const only = options.square ? parseSquare(options.square) : undefined;
    const context = this.pos.ctx();
    const found: Move[] = [];
    for (const from of [...this.pos.board[this.pos.turn]].sort(reading)) {
      if (only !== undefined && from !== only) continue;
      const pawn = this.pos.board.pawn.has(from);
      for (const to of [...this.pos.dests(from, context)].sort(reading)) {
        const last = pawn && (squareRank(to) === 0 || squareRank(to) === 7);
        for (const promotion of last ? PROMOTIONS : [undefined]) {
          const move: NormalMove = { from, to, promotion };
          const pos = this.pos;
          const about = this.describe(move) as Move;
          Object.defineProperty(about, 'san', { enumerable: true, get: () => makeSanAndPlay(pos.clone(), move) });
          found.push(about);
        }
      }
    }
    return found;
  }
}


