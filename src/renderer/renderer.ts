import { initProfiles } from './profiles';
import { initAbout } from './about';
import { $ } from './ui';
import type { TextKey } from '../core/i18n';
import { onLanguageChange, setLanguage, t, translateText } from './language';
import { initEngines } from './engines';
import { openGame, setBlind, tryAnother, onShowGames, setStudyMode, deepenFinding, setOnPlayFromHere, setConfig, initGames, reloadAll } from './games';
import { refreshSettings, initSettings } from './settings';
import { refreshPlay, initPlay, preparePosition } from './play';
import { refreshCharts, forgetReturn, initCharts, prepareReturn, hasReturn } from './charts';
import { initGlossary } from './glossary';
import { initReport } from './report';

type Tema = 'auto' | 'claro' | 'escuro';
const THEMES: Tema[] = ['auto', 'claro', 'escuro'];
const THEME_KEYS: Record<Tema, TextKey> = { auto: 'ui.theme.auto', claro: 'ui.theme.light', escuro: 'ui.theme.dark' };
let currentTheme: Tema = 'escuro';

/** The saved theme; without a saved choice (first run) the program opens dark. "auto" is a choice too: it follows the system. */
const savedTheme = (valor: string | null): Tema => (valor === 'auto' || valor === 'claro' || valor === 'escuro' ? valor : 'escuro');

function applyTheme(tema: Tema): void {
  currentTheme = tema;
  if (tema === 'auto') document.documentElement.removeAttribute('data-tema');
  else document.documentElement.setAttribute('data-tema', tema);
  $('rotuloTema').textContent = t(THEME_KEYS[tema]);
  try {
    localStorage.setItem('tema', tema);
  } catch {
    // no storage: the theme only lasts for this session
  }
}

function initTheme(): void {
  let current: Tema = 'escuro';
  try {
    current = savedTheme(localStorage.getItem('tema'));
  } catch {
    // ignora
  }
  applyTheme(current);
  $('btnTema').addEventListener('click', () => applyTheme(THEMES[(THEMES.indexOf(currentTheme) + 1) % THEMES.length]!));
  onLanguageChange(() => applyTheme(currentTheme));
}

type CorTabuleiro = 'verde' | 'marrom' | 'azul';
const COLORS: CorTabuleiro[] = ['verde', 'marrom', 'azul'];
const COLOR_KEYS: Record<CorTabuleiro, TextKey> = { verde: 'ui.board.green', marrom: 'ui.board.brown', azul: 'ui.board.blue' };
let currentColor: CorTabuleiro = 'verde';

function applyColor(c: CorTabuleiro): void {
  currentColor = c;
  if (c === 'verde') document.documentElement.removeAttribute('data-tabuleiro');
  else document.documentElement.setAttribute('data-tabuleiro', c);
  $('rotuloTabuleiro').textContent = t(COLOR_KEYS[c]);
  try {
    localStorage.setItem('tabuleiro', c);
  } catch {
    // no storage: the color only lasts for this session
  }
}

function initBoardColor(): void {
  let current: CorTabuleiro = 'verde';
  try {
    const salvo = localStorage.getItem('tabuleiro');
    if (salvo === 'marrom' || salvo === 'azul') current = salvo;
  } catch {
    // ignora
  }
  applyColor(current);
  $('btnTabuleiro').addEventListener('click', () => applyColor(COLORS[(COLORS.indexOf(currentColor) + 1) % COLORS.length]!));
  onLanguageChange(() => applyColor(currentColor));
}

/* board size (a fraction of the maximum that fits in the window) */
const SCALE = { min: 0.5, max: 1.3, passo: 0.05, isDefault: 0.85 };

function applyScale(v: number): void {
  const valor = Math.max(SCALE.min, Math.min(SCALE.max, Math.round(v * 100) / 100));
  document.documentElement.style.setProperty('--escala-tabuleiro', String(valor));
  $<HTMLInputElement>('ajEscala').value = String(Math.round(valor * 100));
  $('ajEscalaTxt').textContent = `${Math.round(valor * 100)}%`;
  try {
    localStorage.setItem('escalaTabuleiro', String(valor));
  } catch {
    // no storage: the size only lasts for this session
  }
  // the board measures its own space when drawn; it signals that the space changed
  window.dispatchEvent(new Event('resize'));
  document.body.dispatchEvent(new Event('chessground.resize'));
}

function initScale(): void {
  let current = SCALE.isDefault;
  try {
    const salvo = Number(localStorage.getItem('escalaTabuleiro'));
    if (salvo >= SCALE.min && salvo <= SCALE.max) current = salvo;
  } catch {
    // ignora
  }
  applyScale(current);
  const ler = () => Number(document.documentElement.style.getPropertyValue('--escala-tabuleiro')) || SCALE.isDefault;
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-escala]')) {
    b.addEventListener('click', () => applyScale(ler() + Number(b.dataset['escala']) * SCALE.passo));
  }
  $('ajEscala').addEventListener('input', () => applyScale(Number($<HTMLInputElement>('ajEscala').value) / 100));
}

/** The yellow vertical bar next to the board: dragging it changes only the board size (not the text). */
function initScaleBar(): void {
  const bar = $('divisorTab');
  const ler = () => Number(document.documentElement.style.getPropertyValue('--escala-tabuleiro')) || SCALE.isDefault;
  let start: { x: number; escala: number } | null = null;
  // the board is as tall as (window height - 260px) x scale, so moving the bar by dx pixels changes it by dx pixels
  const base = () => Math.max(200, window.innerHeight - 260);
  bar.addEventListener('pointerdown', (e) => {
    start = { x: e.clientX, escala: ler() };
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('arrastando');
    e.preventDefault();
  });
  bar.addEventListener('pointermove', (e) => {
    if (start) applyScale(start.escala + (e.clientX - start.x) / base());
  });
  const stop = () => {
    start = null;
    bar.classList.remove('arrastando');
  };
  bar.addEventListener('pointerup', stop);
  bar.addEventListener('pointercancel', stop);
  bar.addEventListener('dblclick', () => applyScale(SCALE.isDefault));
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    applyScale(ler() + (e.key === 'ArrowRight' ? 1 : -1) * SCALE.passo);
  });
}

/** After restoring a backup: re-reads the saved visual preferences and applies them (theme, color and board size). */
function restoreScreenPrefs(): void {
  try {
    applyTheme(savedTheme(localStorage.getItem('tema')));
    const cor = localStorage.getItem('tabuleiro');
    applyColor(cor === 'marrom' || cor === 'azul' ? cor : 'verde');
    const escala = Number(localStorage.getItem('escalaTabuleiro'));
    if (escala >= SCALE.min && escala <= SCALE.max) applyScale(escala);
  } catch {
    // no storage: nothing to reapply
  }
}

/** Ctrl + mouse wheel changes the zoom of the whole interface (the main process remembers the value). */
function initWheelZoom(): void {
  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      window.api.window.zoom(e.deltaY < 0 ? 1 : -1);
    },
    { passive: false },
  );
}

const PAGES = ['partidas', 'estudos', 'jogar', 'graficos', 'motores', 'ajustes'] as const;
type Pagina = (typeof PAGES)[number];

function show(destino: Pagina): void {
  // the Studies item shares the Games screen: the same list, board and moves, with the author's annotated games
  const naTelaDePartidas = destino === 'partidas' || destino === 'estudos';
  if (!naTelaDePartidas) forgetReturn();
  for (const b of document.querySelectorAll<HTMLButtonElement>('#barra button[data-view]')) {
    b.classList.toggle('ativo', b.dataset['view'] === destino);
  }
  $('viewPartidas').hidden = !naTelaDePartidas;
  $('viewJogar').hidden = destino !== 'jogar';
  $('viewGraficos').hidden = destino !== 'graficos';
  $('viewMotores').hidden = destino !== 'motores';
  $('viewAjustes').hidden = destino !== 'ajustes';
  if (destino === 'graficos') void refreshCharts();
  $('btnVoltarLista').hidden = !naTelaDePartidas || !hasReturn();
  $('btnVoltarJogo').hidden = $('btnVoltarLista').hidden;
  if (naTelaDePartidas) {
    setStudyMode(destino === 'estudos');
    onShowGames();
  }
  if (destino === 'ajustes') void refreshSettings();
  if (destino === 'jogar') void refreshPlay();
}

function initNavigation(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('#barra button[data-view]')) {
    b.addEventListener('click', () => show(b.dataset['view'] as Pagina));
  }
}

// any button with data-manual opens the discoveries guide
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-manual]')) {
  b.addEventListener('click', () => {
    void window.api.manual.open().then((erro) => {
      if (erro) window.alert(t('ui.guide.open_failed', { reason: translateText(erro) }));
    });
  });
}

$('btnManualUsuario').addEventListener('click', () => {
  void window.api.manual.openUserManual().then((erro) => {
    if (erro) window.alert(t('ui.guide.open_failed', { reason: translateText(erro) }));
  });
});

setLanguage('auto'); // already in the system language; the choice saved in Settings takes effect as soon as the configuration loads
initTheme();
initGlossary();
initReport();
initBoardColor();
initScale();
initAbout();
initScaleBar();
initWheelZoom();
initNavigation();
initPlay((id) => {
  show('partidas');
  void openGame(id);
});
/**
 * From a game opened through the Charts list, goes back to the same list (button, Alt + ← and the mouse back button).
 */
function backToList(): void {
  if ($('viewPartidas').hidden || !hasReturn()) return;
  prepareReturn();
  show('graficos');
}
$('btnVoltarLista').addEventListener('click', backToList);
$('btnVoltarJogo').addEventListener('click', backToList);
document.addEventListener('keydown', (e) => {
  if (e.altKey && e.key === 'ArrowLeft') backToList();
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 3) backToList();
});
document.addEventListener('blunderfind:ir', (e) => {
  const { page, tab, est } = (e as CustomEvent<{ page: Pagina; tab?: string; est?: string }>).detail;
  show(page);
  if (tab) document.querySelector<HTMLButtonElement>(`#grAbas button[data-ir="${tab}"]`)?.click();
  if (est) document.querySelector<HTMLButtonElement>(`#grEst button[data-ir-est="${est}"]`)?.click();
});
initCharts(
  (id, ply, blind) => {
    show('partidas');
    $('btnVoltarLista').hidden = !hasReturn(); // "Open" saved where it came from
    $('btnVoltarJogo').hidden = $('btnVoltarLista').hidden; // the same, beside the board (the list may be hidden by Zen)
    void openGame(id, ply).then(() => (blind ? setBlind(true).then(tryAnother) : undefined));
  },
  (ids) => {
    deepenFinding(ids); // the progress strip appears on the Games screen
  },
);
setOnPlayFromHere((pedido) => {
  if (preparePosition(pedido)) show('jogar');
});
// the configuration (your names) must be ready before opening games, so the board is turned the right way
void initSettings(setConfig, reloadAll, restoreScreenPrefs).then(() => {
  initGames();
  initProfiles();
});
initEngines();
