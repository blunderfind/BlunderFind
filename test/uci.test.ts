import { describe, expect, it } from 'vitest';
import { parseInfo, parseOption } from '../src/core/uci';

describe('lerOpcao', () => {
  it('lê opção numérica com limites', () => {
    expect(parseOption('option name Hash type spin default 16 min 1 max 33554432')).toEqual({
      name: 'Hash', kind: 'spin', isDefault: '16', min: 1, max: 33554432,
    });
  });

  it('lê nome com espaços e opção booleana', () => {
    expect(parseOption('option name Use NNUE type check default true')).toEqual({
      name: 'Use NNUE', kind: 'check', isDefault: 'true',
    });
  });

  it('lê lista de valores (combo)', () => {
    expect(parseOption('option name Style type combo default Normal var Solid var Normal var Risky')).toEqual({
      name: 'Style', kind: 'combo', isDefault: 'Normal', options: ['Solid', 'Normal', 'Risky'],
    });
  });

  it('lê texto e botão, e ignora o que não é opção', () => {
    expect(parseOption('option name WeightsFile type string default <autodiscover>')?.isDefault).toBe('<autodiscover>');
    expect(parseOption('option name Clear Hash type button')).toEqual({ name: 'Clear Hash', kind: 'button' });
    expect(parseOption('id name Stockfish 18')).toBeNull();
  });
});

describe('lerInfo', () => {
  it('lê profundidade, pontuação em centipeões e linha principal', () => {
    const i = parseInfo('info depth 12 seldepth 16 multipv 1 score cp 31 nodes 9000 nps 450000 time 20 pv e2e4 e7e5 g1f3');
    expect(i).toMatchObject({ depth: 12, multipv: 1, cp: 31, nodes: 9000, nps: 450000, timeMs: 20 });
    expect(i?.pv).toEqual(['e2e4', 'e7e5', 'g1f3']);
  });

  it('lê mate, inclusive contra você', () => {
    expect(parseInfo('info depth 20 score mate 3 pv h5f7')?.mate).toBe(3);
    expect(parseInfo('info depth 20 score mate -2 pv a1a2')?.mate).toBe(-2);
  });

  it('aceita marcadores de limite antes dos números seguintes', () => {
    const i = parseInfo('info depth 9 score cp 15 lowerbound nodes 500 pv e2e4');
    expect(i?.cp).toBe(15);
    expect(i?.pv).toEqual(['e2e4']);
  });

  it('ignora "info string" e linhas sem dados úteis', () => {
    expect(parseInfo('info string NNUE evaluation using nn-xyz.nnue')).toBeNull();
    expect(parseInfo('bestmove e2e4')).toBeNull();
  });
});
