import { describe, expect, it } from 'vitest';
import { Library } from '../src/core/library';
import { readGame, withHeaders } from '../src/core/pgn';

const PGN = '[Event ""]\n[White ""]\n[Black ""]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *';

describe('editar os dados de uma partida', () => {
  it('troca valores de cabeçalho e acrescenta os que faltam, sem mexer nos lances', () => {
    const novo = withHeaders(PGN, { White: 'Kaissa', Black: 'Chaos', Date: '1974.08.07' });
    const g = readGame(novo);
    expect(g.white).toBe('Kaissa');
    expect(g.black).toBe('Chaos');
    expect(g.date).toBe('1974.08.07');
    expect(g.plies).toBe(4);
    expect(novo).toContain('1. e4 e5 2. Nf3 Nc6');
  });

  it('aspas e barras no nome ficam escapadas e voltam iguais', () => {
    const g = readGame(withHeaders(PGN, { White: 'Ana "Anita" \ Silva' }));
    expect(g.white).toBe('Ana "Anita" \ Silva');
  });

  it('a biblioteca muda o id junto, e recusa quando viraria duplicata', () => {
    const lib = new Library();
    lib.importText(PGN);
    lib.importText(withHeaders(PGN, { White: 'B', Black: 'C' }));
    const antigo = lib.list().find((p) => p.white === '?')!.id;
    const r = lib.edit(antigo, { White: 'A', Black: 'A' });
    expect(r.oldId).toBe(antigo);
    expect(r.newId).not.toBe(antigo);
    expect(lib.get(antigo)).toBeUndefined();
    expect(lib.get(r.newId)!.white).toBe('A');
    expect(() => lib.edit(r.newId, { White: 'B', Black: 'C' })).toThrow();
  });

  it('exclui uma partida', () => {
    const lib = new Library();
    lib.importText(PGN);
    const id = lib.list()[0]!.id;
    expect(lib.remove(id)).toBe(true);
    expect(lib.remove(id)).toBe(false);
    expect(lib.size).toBe(0);
  });
});
