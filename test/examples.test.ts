import { describe, expect, it } from 'vitest';
import { examplesPerCause } from '../src/core/examples';
import type { ErrorKey } from '../src/core/mistakes';
import type { ProfileGame } from '../src/core/profile';

const erro = (id: string, chave: ErrorKey, perda: number, extra: Partial<ProfileGame> = {}): ProfileGame =>
  ({
    id,
    date: '2026.10.01',
    source: 'analise',
    lossByOneMove: true,
    decisive: { ply: 20, number: '10.', san: 'Nf3', loss: perda, mistakeType: { key: chave } },
    ...extra,
  }) as ProfileGame;

describe('exemplosPorCausa', () => {
  it('pega, de cada causa, as de maior perda, na ordem do BASE', () => {
    const r = examplesPerCause(
      [
        erro('a', 'tactic', 300),
        erro('b', 'tactic', 900),
        erro('c', 'tactic', 500),
        erro('d', 'tactic', 400),
        erro('e', 'loose_piece', 350),
        erro('f', 'mate', 1000),
      ],
      2,
    );
    expect(r.map((x) => x.key)).toEqual(['loose_piece', 'tactic', 'mate']);
    expect(r[1]!.total).toBe(4);
    expect(r[1]!.examples.map((p) => p.id)).toEqual(['b', 'c']);
  });

  it('só mostra partidas analisadas pelo app, mas conta todas no total', () => {
    const r = examplesPerCause([erro('a', 'mate', 900, { source: 'pgn' }), erro('b', 'mate', 300)]);
    expect(r[0]).toMatchObject({ key: 'mate', total: 2 });
    expect(r[0]!.examples.map((p) => p.id)).toEqual(['b']);
  });

  it('ignora o que não é derrota por um erro só ou não tem causa', () => {
    const r = examplesPerCause([erro('a', 'tactic', 900, { lossByOneMove: false }), erro('b', 'tactic', 800, { decisive: { ply: 4, number: '2.', san: 'e4', loss: 800 } })]);
    expect(r).toEqual([]);
  });

  it('empate na perda: a partida mais nova primeiro', () => {
    const r = examplesPerCause([erro('velha', 'tactic', 500, { date: '2026.01.01' }), erro('nova', 'tactic', 500, { date: '2026.10.01' })]);
    expect(r[0]!.examples.map((p) => p.id)).toEqual(['nova', 'velha']);
  });
});
