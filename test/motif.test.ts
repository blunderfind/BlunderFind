import { describe, expect, it } from 'vitest';
import { motifOf } from '../src/core/motif';

const name = (fen: string, uci: string) => motifOf(fen, uci)?.motif;

describe('nome do golpe', () => {
  it('garfo: um cavalo no rei e na torre', () => {
    expect(motifOf('2r3k1/8/8/3N4/8/8/8/6K1 w - - 0 1', 'd5e7')).toEqual({ motif: 'fork', targets: ['c8', 'g8'] });
  });

  it('cravada: bispo prende o cavalo na frente do rei', () => {
    expect(motifOf('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')).toEqual({ motif: 'pin', targets: ['c6', 'e8'] });
  });

  it('espeto: o rei sai e a dama atrás cai', () => {
    expect(motifOf('3q4/8/8/8/3k4/8/8/R5K1 w - - 0 1', 'a1d1')).toEqual({ motif: 'skewer', targets: ['d4', 'd8'] });
  });

  it('ataque descoberto: o cavalo sai atacando a torre e a torre de trás pega a dama', () => {
    expect(motifOf('3qk3/7r/8/8/3N4/8/8/3RK3 w - - 0 1', 'd4f5')).toBeUndefined();
    expect(motifOf('3qk3/6r1/8/8/3N4/8/8/3RK3 w - - 0 1', 'd4f5')).toEqual({ motif: 'discovered', targets: ['d8'] });
  });

  it('linha aberta com uma ameaça só não leva o nome', () => {
    expect(name('3qk3/8/8/8/3N4/8/8/3RK3 w - - 0 1', 'd4b3')).toBeUndefined();
  });

  it('não dá nome quando a peça do golpe pode ser simplesmente capturada', () => {
    expect(name('2r2bk1/8/8/3N4/8/8/8/6K1 w - - 0 1', 'd5e7')).toBeUndefined();
  });

  it('torre que só recua na própria coluna não é ataque descoberto', () => {
    expect(name('4q2k/8/8/4R3/8/8/8/6K1 w - - 0 1', 'e5e2')).toBeUndefined();
  });

  it('dama mirando cavalo com torre atrás não é cravada', () => {
    expect(name('r6k/8/n7/8/8/8/8/1Q4K1 w - - 0 1', 'b1a1')).toBeUndefined();
  });

  it('lance comum, ilegal ou ausente: sem nome', () => {
    expect(name('4k3/7p/8/8/8/8/8/R3K3 w - - 0 1', 'a1a2')).toBeUndefined();
    expect(name('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'a1a8')).toBeUndefined();
    expect(motifOf('4k3/8/8/8/8/8/8/4K3 w - - 0 1', undefined)).toBeUndefined();
  });
});
