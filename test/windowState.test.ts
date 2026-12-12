import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOW, normalizeWindow, normalizeZoom, nextZoom, type Rectangle } from '../src/core/windowState';

describe('zoom', () => {
  it('sobe e desce de 10 em 10%, com limites, e Ctrl 0 volta a 100%', () => {
    expect(nextZoom(1, 'mais')).toBe(1.1);
    expect(nextZoom(1, 'menos')).toBe(0.9);
    expect(nextZoom(0.5, 'menos')).toBe(0.5);
    expect(nextZoom(2, 'mais')).toBe(2);
    expect(nextZoom(1.3, 'zero')).toBe(1);
  });

  it('não acumula erro de ponto flutuante', () => {
    let z = 1;
    for (let i = 0; i < 3; i++) z = nextZoom(z, 'mais');
    expect(z).toBe(1.3);
  });

  it('lixo gravado vira 100%', () => {
    expect(normalizeZoom(undefined)).toBe(1);
    expect(normalizeZoom('abc')).toBe(1);
    expect(normalizeZoom(9)).toBe(1);
    expect(normalizeZoom(0.85)).toBe(0.85);
  });
});

const tela: Rectangle = { x: 0, y: 0, width: 1920, height: 1040 };
const segunda: Rectangle = { x: 1920, y: 0, width: 1920, height: 1040 };

describe('normalizarJanela', () => {
  it('lembra tamanho, posição e se estava maximizada', () => {
    expect(normalizeWindow({ x: 100, y: 80, width: 1500, height: 900, maximized: true }, [tela])).toEqual({
      x: 100, y: 80, width: 1500, height: 900, maximized: true,
    });
  });

  it('sem nada gravado (ou lixo), usa o tamanho padrão', () => {
    expect(normalizeWindow(undefined, [tela])).toEqual(DEFAULT_WINDOW);
    expect(normalizeWindow({ width: 'x' }, [tela])).toEqual(DEFAULT_WINDOW);
  });

  it('não deixa a janela ficar menor que o mínimo nem maior que o monitor', () => {
    const r = normalizeWindow({ width: 300, height: 200 }, [tela]);
    expect([r.width, r.height]).toEqual([980, 640]);
    const g = normalizeWindow({ width: 9000, height: 9000 }, [tela]);
    expect([g.width, g.height]).toEqual([1920, 1040]);
  });

  it('descarta a posição quando o monitor onde ela estava não existe mais', () => {
    const gravada = { x: 2100, y: 50, width: 1400, height: 800, maximized: false };
    expect(normalizeWindow(gravada, [tela, segunda]).x).toBe(2100); // segundo monitor presente
    const so = normalizeWindow(gravada, [tela]); // segundo monitor desligado
    expect(so.x).toBeUndefined();
    expect(so.y).toBeUndefined();
    expect(so.width).toBe(1400); // o tamanho continua valendo
  });

  it('descarta posição quase toda fora da tela', () => {
    expect(normalizeWindow({ x: 1850, y: 1000, width: 1400, height: 800 }, [tela]).x).toBeUndefined();
  });
});
