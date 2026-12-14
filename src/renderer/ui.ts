import type { Material, PieceType } from '../core/material';
import { num } from '../core/i18n';
import type { BlunderFindApi } from '../shared/api';
import { chosenLanguage } from './language';

declare global {
  interface Window {
    api: BlunderFindApi;
  }
}

/** A position from another game to start playing against the engine from. */
export interface PositionRequest {
  fen: string;
  /** moves (UCI) already made before the engine replies, e.g. the best move suggested by the analysis */
  initialMoves: string[];
  /** text for the user ("game X – Y, instead of 10.Rg1") */
  description: string;
  /** the color of whoever will play against the engine */
  color: 'w' | 'b';
}

export const $ =<T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`elemento #${id} não encontrado`);
  return el as T;
};

export function cell(texto: string, classe?: string): HTMLTableCellElement {
  const td = document.createElement('td');
  td.textContent = texto;
  if (classe) td.className = classe;
  return td;
}

export function makeElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  classe?: string,
  texto?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

const PIECE_NAME: Record<PieceType, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

/**
 * Shows, in a player's bar, the pieces they captured (drawn like the board's) and the "+N" of points when they are
 * ahead in material.
 */
export function showMaterial(barra: HTMLElement, m: Material, lado: 'white' | 'black'): void {
  const capturadas = lado === 'white' ? m.capturedByWhite : m.capturedByBlack;
  const corDasPecas = lado === 'white' ? 'black' : 'white'; // they capture the opponent's pieces
  barra.querySelector('.capt')?.replaceChildren(
    ...capturadas.map((t) => {
      const peca = document.createElement('piece');
      peca.className = `${PIECE_NAME[t]} ${corDasPecas}`;
      return peca;
    }),
  );
  const vantagem = lado === 'white' ? m.difference : -m.difference;
  const el = barra.querySelector('.vant');
  if (el) el.textContent = vantagem > 0 ? `+${vantagem}` : '';
}

/** "2026.10.30" -> "30/10/2026" (pt) or "Oct 30, 2026" (en); incomplete dates stay as they came. */
export function formatDate(d: string): string {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(d);
  if (!m) return d.replace(/\?/g, '–');
  if (chosenLanguage() === 'pt' || chosenLanguage() === 'es') return `${m[3]}/${m[2]}/${m[1]}`;
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
}

/** A number with decimal places in the language's style (7,9 in Portuguese, 7.9 in English). */
export function decimal(n: number, casas = 1): string {
  return num(chosenLanguage(), n, casas);
}

/**
 * The capybara of the empty states (decorative: the text beside it already says everything, so no alternative text).
 */
export function mascot(tamanho = 88): HTMLImageElement {
  const img = document.createElement('img');
  img.className = 'mascote';
  img.src = 'capivara.svg';
  img.alt = '';
  img.width = tamanho;
  img.height = tamanho;
  return img;
}
