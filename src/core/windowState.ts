export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SavedWindow extends Partial<Rectangle> {
  width: number;
  height: number;
  maximized: boolean;
}

export const DEFAULT_WINDOW: SavedWindow = { width: 1360, height: 860, maximized: false };
export const MIN_WINDOW = { width: 980, height: 640 };

/** Zoom of the whole interface (Ctrl + / Ctrl - / Ctrl 0 / Ctrl + mouse wheel). */
export const ZOOM = { min: 0.5, max: 2, passo: 0.1 };

export function nextZoom(atual: number, acao: 'mais' | 'menos' | 'zero'): number {
  if (acao === 'zero') return 1;
  const v = Math.round((atual + (acao === 'mais' ? 1 : -1) * ZOOM.passo) * 100) / 100;
  return Math.max(ZOOM.min, Math.min(ZOOM.max, v));
}

/** Accepts anything stored and returns a valid zoom (1 = 100%). */
export function normalizeZoom(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= ZOOM.min && n <= ZOOM.max ? Math.round(n * 100) / 100 : 1;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined);

function overlap(a: Rectangle, b: Rectangle): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Validates what was stored: respects the minimum size and only reuses the position if a reasonable part of the
 * window still falls inside some monitor (avoids opening off-screen after changing monitor or resolution).
 */
export function normalizeWindow(bruto: unknown, monitores: Rectangle[]): SavedWindow {
  const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>;
  const largura = num(b['width']);
  const altura = num(b['height']);
  if (largura === undefined || altura === undefined) return { ...DEFAULT_WINDOW };

  const maior = monitores.reduce((m, r) => ({ w: Math.max(m.w, r.width), h: Math.max(m.h, r.height) }), { w: 0, h: 0 });
  const limite = (v: number, min: number, max: number) => Math.max(min, max > 0 ? Math.min(v, max) : v);
  const resultado: SavedWindow = {
    width: limite(largura, MIN_WINDOW.width, maior.w),
    height: limite(altura, MIN_WINDOW.height, maior.h),
    maximized: b['maximized'] === true,
  };

  const x = num(b['x']);
  const y = num(b['y']);
  if (x !== undefined && y !== undefined) {
    const area = { x, y, width: resultado.width, height: resultado.height };
    const visivel = monitores.some((m) => overlap(area, m) >= Math.min(area.width * area.height, 200 * 200));
    if (visivel) {
      resultado.x = x;
      resultado.y = y;
    }
  }
  return resultado;
}
