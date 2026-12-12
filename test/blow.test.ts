import { describe, expect, it } from 'vitest';
import { whereBlow, whereGift } from '../src/core/blow';

describe('de onde veio o golpe', () => {
  it('na peça que acabou de pousar: de graça ou em troca', () => {
    expect(whereBlow('3rk3/8/8/8/8/8/8/Q5K1 w - - 0 1', 'a1d4', 'd8d4')).toBe('landed_free');
    expect(whereBlow('3rk3/8/8/8/8/4P3/8/Q5K1 w - - 0 1', 'a1d4', 'd8d4')).toBe('landed_trade');
  });

  it('em outra peça: já solta, defesa retirada, troca cara ou linha aberta', () => {
    expect(whereBlow('r6k/8/8/8/N7/8/8/6K1 w - - 0 1', 'g1h2', 'a8a4')).toBe('left_loose');
    expect(whereBlow('3r2k1/8/8/8/3N4/8/1B6/6K1 w - - 0 1', 'b2a3', 'd8d4')).toBe('left_defence');
    expect(whereBlow('3r2k1/8/8/8/3N4/4P3/8/6K1 w - - 0 1', 'g1h2', 'd8d4')).toBe('left_trade');
    expect(whereBlow('3r2k1/8/8/8/3N4/8/8/3Q2K1 w - - 0 1', 'd4f5', 'd8d1')).toBe('left_line');
  });

  it('xeque sem captura', () => {
    expect(whereBlow('3r2k1/8/8/8/8/8/P7/6K1 w - - 0 1', 'a2a3', 'd8d1')).toBe('check');
  });

  it('não inventa: resposta calma, lance ilegal ou sem resposta', () => {
    expect(whereBlow('3r2k1/8/8/8/8/8/P7/6K1 w - - 0 1', 'a2a3', 'd8d7')).toBeUndefined();
    expect(whereBlow('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'a1a8', 'e8e7')).toBeUndefined();
    expect(whereBlow('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1e2', undefined)).toBeUndefined();
  });
});

describe('onde estava o presente', () => {
  it('na peça que o adversário acabou de mover', () => {
    expect(whereGift('3qk3/8/8/8/8/8/8/3RK3 b - - 0 1', 'd8d5', 'd1d5', false)).toBe('gift_landed_free');
    expect(whereGift('3qk3/8/4p3/8/8/8/8/3RK3 b - - 0 1', 'd8d5', 'd1d5', false)).toBe('gift_landed_trade');
  });

  it('capturou, mas com a peça errada', () => {
    expect(whereGift('3qk3/8/8/8/8/8/8/1B1RK3 b - - 0 1', 'd8d3', 'b1d3', false, 'd1d3')).toBe('gift_wrong_piece');
    expect(whereGift('3qk3/8/8/8/8/8/8/1B1RK3 b - - 0 1', 'd8d3', 'b1d3', false, 'e1f2')).toBe('gift_landed_free');
  });

  it('em outra peça: solta, sem a defesa, defendida ou pela linha aberta', () => {
    expect(whereGift('4k3/8/8/n7/8/8/8/R3K3 b - - 0 1', 'e8e7', 'a1a5', false)).toBe('gift_loose');
    expect(whereGift('3bk3/8/8/n7/8/8/8/R3K3 b - - 0 1', 'd8e7', 'a1a5', false)).toBe('gift_defence');
    expect(whereGift('4k3/8/1p6/n7/8/8/8/R3K3 b - - 0 1', 'e8e7', 'a1a5', false)).toBe('gift_trade');
    expect(whereGift('3qk3/8/8/3n4/8/8/8/3RK3 b - - 0 1', 'd5f4', 'd1d8', false)).toBe('gift_line');
  });

  it('no rei ou num lance calmo, e nada inventado', () => {
    expect(whereGift('4k3/7p/8/8/8/8/8/R3K3 b - - 0 1', 'h7h6', 'a1a8', false)).toBe('gift_check');
    expect(whereGift('4k3/7p/8/8/8/8/8/R3K3 b - - 0 1', 'h7h6', 'a1a8', true)).toBe('gift_mate');
    expect(whereGift('4k3/7p/8/8/8/8/8/R3K3 b - - 0 1', 'h7h6', 'a1a2', false)).toBe('gift_quiet');
    // lance calmo que passa a atacar o cavalo sem defesa
    expect(whereGift('4k3/7p/8/n7/8/8/8/1R2K3 b - - 0 1', 'h7h6', 'b1a1', false)).toBe('gift_threat');
    expect(whereGift('4k3/7p/8/8/8/8/8/R3K3 b - - 0 1', 'h7h6', undefined, false)).toBeUndefined();
  });
});
