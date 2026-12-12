import { describe, expect, it } from 'vitest';
import { Library } from '../src/core/library';
import { readGame } from '../src/core/pgn';
import { addNotes, takeNotes } from '../src/core/sharedNotes';

const PGN = '[Event "X"]\n[White "Ana"]\n[Black "Bia"]\n[Result "*"]\n\n1. e4 {[%clk 0:05:00]} e5 $1 (1... c5 2. Nf3) 2. Nf3 Nc6 *';
const NOTAS = [
  { ply: 0, author: 'Ana', text: 'Boa partida' },
  { ply: 2, author: 'Ana', text: 'Temi o {ataque}\nno centro' },
  { ply: 4, author: 'Ana', text: 'Aqui: sem ideia' },
];

describe('notas que viajam dentro do PGN', () => {
  it('escreve depois do lance certo, sem estragar a partida, e lê de volta', () => {
    const com = addNotes(PGN, NOTAS);
    expect(readGame(com).plies).toBe(4);
    expect(readGame(com).id).toBe(readGame(PGN).id);
    expect(com).toContain('e5 $1 {[%bfnote] Ana: Temi o (ataque) no centro}');
    expect(com).toContain('[%clk 0:05:00]');
    const r = takeNotes(com);
    expect(r.notes).toEqual([
      { ply: 0, author: 'Ana', text: 'Boa partida' },
      { ply: 2, author: 'Ana', text: 'Temi o (ataque) no centro' },
      { ply: 4, author: 'Ana', text: 'Aqui: sem ideia' },
    ]);
    expect(r.pgn).not.toContain('bfnote');
    expect(readGame(r.pgn).id).toBe(readGame(PGN).id);
  });

  it('um PGN sem notas volta igual', () => {
    expect(takeNotes(PGN)).toEqual({ pgn: PGN, notes: [] });
  });

  it('importar o arquivo do outro não duplica a partida e entrega as notas', async () => {
    const lib = new Library();
    const recebidas: string[] = [];
    lib.onNotes = (id, notes) => recebidas.push(`${id}:${notes.length}`);
    lib.importText(PGN);
    const id = lib.list()[0]!.id;
    const r = await lib.importTextAsync(addNotes(PGN, NOTAS), { minMoves: 30 });
    expect(r.added).toBe(0);
    expect(r.duplicates).toBe(1);
    expect(r.openId).toBe(id);
    expect(recebidas).toEqual([`${id}:3`]);
    expect(lib.size).toBe(1);
  });
});
