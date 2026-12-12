import { Chessground } from '@lichess-org/chessground';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { GameDetail } from '../core/gameDetail';
import { examplesPerCause, type CauseExamples } from '../core/examples';
import type { TextKey } from '../core/i18n';
import { NO_NAME, type Finding, type ProfileGame } from '../core/profile';
import type { PaceRating } from '../core/rating';
import { $, makeElement, formatDate } from './ui';
import { onLanguageChange, say, t } from './language';

/**
 * The game report: a page to print or save as PDF, with the numbers in words and, for each kind of mistake, the
 * heaviest moments drawn on the board ("here it could have been different"): a green arrow on the move the engine
 * preferred, a yellow arrow on the one played (the same colors as the Games screen).
 */

export interface ReportData {
  /** the games the screen shows (already with the filters) */
  games: ProfileGame[];
  base: Finding | null;
  others: Finding[];
  ratings: PaceRating[];
  sourceName: (origem: string) => string;
}

/**
 * Each opening of the report counts as one generation: if the user closes it midway, what was still loading is
 * discarded.
 */
let generation = 0;

const arrowButton = (uci: string, brush: string): DrawShape => ({ orig: uci.slice(0, 2) as Key, dest: uci.slice(2, 4) as Key, brush });

function ratingSection(d: ReportData): HTMLElement | undefined {
  if (d.ratings.length === 0) return undefined;
  const sec = makeElement('section', 'rel-secao');
  const lista = makeElement('ul', 'rel-lista');
  for (const r of d.ratings) {
    let linha = `${t('ui.charts.rating.label', { rhythm: t(`ui.charts.rating.${r.pace}` as TextKey), site: d.sourceName(r.origin) })}: ${r.current}`;
    if (r.antes !== undefined) {
      const dif = r.current - r.antes;
      linha += ` (${dif === 0 ? t('ui.charts.rating.same', { games: 30 }) : t('ui.charts.rating.change', { sign: dif > 0 ? '+' : '−', n: Math.abs(dif), games: 30 })})`;
    }
    lista.append(makeElement('li', undefined, linha));
  }
  sec.append(makeElement('h2', undefined, t('ui.report.rating')), lista);
  return sec;
}

function finding(a: Finding): HTMLElement {
  const art = makeElement('article', 'rel-achado');
  art.append(makeElement('h3', undefined, `${a.number} · ${say(a.title)}`), makeElement('p', undefined, say(a.sentence)));
  if (a.composition && a.composition.length > 0) {
    const lista = makeElement('ul', 'rel-lista');
    for (const c of a.composition) lista.append(makeElement('li', undefined, `${say(c.label)}: ${c.percent}%`));
    art.append(lista);
  }
  const treino = makeElement('p', 'rel-treino');
  treino.append(makeElement('b', undefined, t('ui.charts.what_to_do')), document.createTextNode(say(a.training)));
  art.append(treino);
  return art;
}

/** An example: the board before the mistake (to be drawn after it enters the page) and the text beside it. */
function example(p: ProfileGame, det: GameDetail, aDesenhar: (() => void)[]): HTMLElement | undefined {
  const dec = p.decisive;
  const lance = dec && det.moves[dec.ply - 1];
  if (!dec || !lance || lance.san !== dec.san) return undefined;
  const fenAntes = dec.ply === 1 ? det.initialFen : det.moves[dec.ply - 2]!.fen;
  const card = makeElement('div', 'rel-exemplo');
  const tab = makeElement('div', 'rel-tab');
  const text = makeElement('div', 'rel-texto');
  const game = [t('ui.report.game_line', { date: formatDate(p.date), opponent: p.opponent })];
  if (p.opening !== NO_NAME) game.push(p.opening);
  text.append(makeElement('p', 'rel-jogo', game.join(' · ')), makeElement('p', 'rel-lance', t('ui.report.move', { move: `${dec.number}${dec.san}` })));
  const frases = lance.appComment?.map((f) => say(f)).join(' ');
  if (frases) text.append(makeElement('p', undefined, frases));
  card.append(tab, text);
  aDesenhar.push(() => {
    const formas: DrawShape[] = [];
    if (lance.bestUci) formas.push(arrowButton(lance.bestUci, 'green'));
    formas.push(arrowButton(lance.uci, 'yellow'));
    Chessground(tab, {
      fen: fenAntes,
      orientation: p.color === 'white' ? 'white' : 'black',
      turnColor: fenAntes.split(' ')[1] === 'b' ? 'black' : 'white',
      viewOnly: true,
      coordinates: true,
      animation: { enabled: false },
      highlight: { lastMove: false, check: false },
      drawable: { autoShapes: formas },
    });
  });
  return card;
}

function examplesSection(causas: CauseExamples[], detalhes: Map<string, GameDetail>, aDesenhar: (() => void)[]): HTMLElement {
  const sec = makeElement('section', 'rel-secao');
  sec.append(makeElement('h2', undefined, t('ui.report.different')), makeElement('p', 'rel-intro', t('ui.report.different_intro')));
  let algum = false;
  for (const c of causas) {
    const cards = c.examples.flatMap((p) => {
      const det = detalhes.get(p.id);
      const card = det ? example(p, det, aDesenhar) : undefined;
      return card ? [card] : [];
    });
    if (cards.length === 0) continue;
    algum = true;
    sec.append(makeElement('h3', 'rel-causa', t('ui.report.cause_count', { cause: say(c.label), n: c.total })), ...cards);
  }
  if (!algum) sec.append(makeElement('p', 'hint', t('ui.report.no_examples')));
  return sec;
}

export async function openReport(d: ReportData): Promise<void> {
  const minha = ++generation;
  const corpo = $('relatorioCorpo');
  $('relatorio').hidden = false;
  document.body.classList.add('com-relatorio');
  $('relatorioStatus').textContent = '';
  $('relatorio').scrollTop = 0;
  corpo.replaceChildren(makeElement('p', 'hint', t('ui.report.loading')));

  const causas = examplesPerCause(d.games);
  const detalhes = new Map<string, GameDetail>();
  for (const c of causas) {
    for (const p of c.examples) {
      if (minha !== generation) return;
      try {
        detalhes.set(p.id, await window.api.detail(p.id));
      } catch {
        // a game that does not open is left out of the report
      }
    }
  }
  if (minha !== generation) return;

  const aDesenhar: (() => void)[] = [];
  const cabecalho = makeElement('header', 'rel-cabecalho');
  cabecalho.append(
    makeElement('h1', undefined, t('ui.report.title')),
    makeElement('p', 'rel-meta', `${t('ui.report.scope', { n: d.games.length })} ${t('ui.report.generated', { date: formatDate(new Date().toISOString().slice(0, 10).replace(/-/g, '.')) })}`),
  );
  const achados = [d.base, ...d.others].filter((a): a is Finding => Boolean(a));
  const secAchados = makeElement('section', 'rel-secao');
  secAchados.append(makeElement('h2', undefined, t('ui.report.findings')), ...achados.map(finding));
  corpo.replaceChildren(
    ...[cabecalho, ratingSection(d), achados.length > 0 ? secAchados : undefined, examplesSection(causas, detalhes, aDesenhar), makeElement('p', 'rel-rodape', t('ui.report.footer'))].filter(
      (x): x is HTMLElement => Boolean(x),
    ),
  );
  // the board must be on the page (with a size) to be drawn
  for (const draw of aDesenhar) draw();
}

function close(): void {
  generation++;
  $('relatorio').hidden = true;
  document.body.classList.remove('com-relatorio');
  $('relatorioCorpo').replaceChildren();
}

export function initReport(): void {
  $('relatorioFechar').addEventListener('click', close);
  $('relatorioImprimir').addEventListener('click', () => window.print());
  $('relatorioPdf').addEventListener('click', async () => {
    const status = $('relatorioStatus');
    status.textContent = '';
    try {
      const r = await window.api.report.pdf({ title: t('ui.report.pdf_title'), filter: 'PDF' });
      if (r) status.textContent = t('ui.report.pdf_saved', { kb: Math.max(1, Math.round(r.bytes / 1024)) });
    } catch {
      status.textContent = t('ui.report.pdf_failed');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('relatorio').hidden) close();
  });
  // the report's text was already built in the old language: closing is simpler than rebuilding
  onLanguageChange(close);
}
