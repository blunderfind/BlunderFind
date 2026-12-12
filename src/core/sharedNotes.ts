/**
 * Notes that travel inside a PGN, for two people to compare what each one thought: a comment right after the move,
 * marked with [%bfnote] and signed, "{[%bfnote] Ana: I was afraid of the check}". Any chess program shows it as a
 * comment; BlunderFind takes it back out when importing and keeps it beside its own notes.
 */
import { splitHeaders } from './pgn';

export interface SharedNote {
  /** half-move the note is about (1 = first move); 0 = a note about the whole game */
  ply: number;
  author: string;
  text: string;
}

const MARK = '[%bfnote]';
const TOKEN = /\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|\d+\.+|[^\s(){};]+/g;
const RESULT = /^(1-0|0-1|1\/2-1\/2|\*)$/;

const isMove = (t: string): boolean => !/^[{;()$]/.test(t) && !/^\d+\.+$/.test(t) && !RESULT.test(t) && !/^[!?]+$/.test(t);

/** Braces would end the comment, and a colon in the name would be read as the end of the name. */
const clean = (t: string): string => t.replace(/\{/g, '(').replace(/\}/g, ')').replace(/\s+/g, ' ').trim();
const comment = (n: SharedNote): string => `{${MARK} ${clean(n.author).replace(/:/g, ' ') || '?'}: ${clean(n.text)}}`;

const join = (header: string[], tokens: string[]): string =>
  `${header.join('\n')}${header.length ? '\n\n' : ''}${tokens.map((t) => (t.startsWith(';') ? `${t}\n` : t)).join(' ')}\n`;

const headerLines = (pgn: string): string[] => pgn.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[[A-Za-z0-9_]+\s+".*"\]$/.test(l));

/** The PGN with the notes written after their moves. */
export function addNotes(pgn: string, notes: SharedNote[]): string {
  const uteis = notes.filter((n) => n.text.trim() !== '');
  const tokens = splitHeaders(pgn).moves.match(TOKEN) ?? [];
  const saida: string[] = [];
  let ply = 0;
  let nivel = 0;
  let pendentes = uteis.filter((n) => n.ply === 0);
  const soltar = () => {
    saida.push(...pendentes.map(comment));
    pendentes = [];
  };
  for (const t of tokens) {
    if (!t.startsWith('$')) soltar(); // the symbols ($1) stay glued to their move
    saida.push(t);
    if (t === '(') nivel++;
    else if (t === ')') nivel--;
    else if (nivel === 0 && isMove(t)) {
      ply++;
      pendentes = uteis.filter((n) => n.ply === ply);
    }
  }
  soltar();
  return join(headerLines(pgn), saida);
}

/** Takes the shared notes out of a PGN. A text without any comes back exactly as it was. */
export function takeNotes(pgn: string): { pgn: string; notes: SharedNote[] } {
  if (!pgn.includes(MARK)) return { pgn, notes: [] };
  const tokens = splitHeaders(pgn).moves.match(TOKEN) ?? [];
  const saida: string[] = [];
  const notes: SharedNote[] = [];
  let ply = 0;
  let nivel = 0;
  for (const t of tokens) {
    if (t.startsWith('{') && t.slice(1).trim().startsWith(MARK)) {
      const corpo = t.slice(1, -1).trim().slice(MARK.length).trim();
      const corte = corpo.indexOf(':');
      const text = corpo.slice(corte + 1).trim();
      if (text) notes.push({ ply: nivel === 0 ? ply : 0, author: corte > 0 ? corpo.slice(0, corte).trim() : '?', text });
      continue;
    }
    saida.push(t);
    if (t === '(') nivel++;
    else if (t === ')') nivel--;
    else if (nivel === 0 && isMove(t)) ply++;
  }
  return { pgn: join(headerLines(pgn), saida), notes };
}
