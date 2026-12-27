import { Chessground } from '@lichess-org/chessground';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { GameDetail } from '../core/gameDetail';
import { examplesPerCause } from '../core/examples';
import { msg, type TextKey } from '../core/i18n';
import { strengths } from '../core/strengths';
import { NO_NAME, type Finding, type ProfileGame } from '../core/profile';
import type { PaceRating } from '../core/rating';
import { moveCards } from './fullReport';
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
  /** the complete report carries everything the Charts screen shows, instead of only the findings */
  complete?: boolean;
}

/**
 * Each opening of the report counts as one generation: if the user closes it midway, what was still loading is
 * discarded.
 */
let generation = 0;

/** Which report is on screen, for the suggested name of the PDF. */
let showingComplete = false;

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

/** The tabs of the Charts screen, in the order they are printed. */
const TABS = ['geral', 'mapa', 'estudar', 'manias', 'relatorio'];
/** Of the "mistakes to study" cards, the ones that are printed: the blow, the gift and the advantages. */
const STUDIES = ['golpe', 'presente', 'conversao'];

/** What cannot be read on paper goes away; a choice box becomes the choice that was made. */
function forPaper(el: HTMLElement): void {
  for (const sel of el.querySelectorAll('select')) {
    // the copy forgets the choice: it is read from the box on screen
    const chosen = sel.dataset['escolha'] ?? '';
    sel.replaceWith(makeElement('span', 'rel-escolha', chosen));
  }
  // sentences that ask for a click ("three games for today") make no sense on paper
  for (const x of el.querySelectorAll('button, input, progress, [role="tablist"], .so-na-tela')) x.remove();
  for (const x of el.querySelectorAll('details')) x.open = true;
  for (const x of el.querySelectorAll('[id]')) if (!x.closest('svg')) x.removeAttribute('id');
}

/** Everything the Charts screen shows, tab by tab, copied to the printed page. */
function screenSections(d: ReportData): HTMLElement[] {
  const screen = $('grConteudo');
  const names = new Map([...$('grAbas').querySelectorAll('button')].map((b) => [b.dataset['ir'], b.textContent ?? '']));
  for (const sel of screen.querySelectorAll('select')) sel.dataset['escolha'] = sel.value ? (sel.selectedOptions[0]?.text ?? '') : '';
  const copy = screen.cloneNode(true) as HTMLElement;
  // the details that are closed on screen are printed open
  const details = copy.querySelector<HTMLElement>('#grDetalhes');
  if (details) details.hidden = false;
  copy.querySelector('#grPartidasDoAchado')?.remove();
  const report = copy.querySelector('#grRelatorioAba');
  report?.replaceChildren(...moveCards(d.games));
  const blocks = TABS.map((tab) => [tab, [...copy.querySelectorAll<HTMLElement>(`[data-aba="${tab}"]`)]] as const);
  return blocks.flatMap(([tab, found]) => {
    const sec = makeElement('section', 'rel-secao rel-tela');
    for (const el of found) {
      if (el.hidden || el.getAttribute('role') === 'tablist') continue;
      if (el.dataset['est'] && !STUDIES.includes(el.dataset['est'])) continue;
      // the homework card of the habits is a list of things to click
      if (tab === 'manias' && el.querySelector('ol')) continue;
      forPaper(el);
      if (el.textContent?.trim()) sec.append(el);
    }
    if (!sec.hasChildNodes()) return [];
    sec.prepend(makeElement('h2', undefined, names.get(tab) ?? ''));
    return [sec];
  });
}

/** Boards per line: more in the short report, which is mostly boards; the complete one already has all the cards. */
const SHORT_EXAMPLES = 6;
const COMPLETE_EXAMPLES = 3;

interface ExampleGroup {
  /** names the group in the page, so the lines of the report can point at it */
  key: string;
  title: string;
  total: number;
  /** what is counted is moves, not games: only the number goes beside the title */
  moves?: boolean;
  examples: ProfileGame[];
}

type Moment = { ply: number; number: string; san: string };

/** The game as the board needs it: the moment to show takes the place of the decisive mistake. */
const at = (p: ProfileGame, m: Moment): ProfileGame => ({ ...p, decisive: { ply: m.ply, number: m.number, san: m.san, loss: 0 } });

/** The boards of the report: one group for each line that can be clicked. */
function exampleGroups(d: ReportData): ExampleGroup[] {
  const per = d.complete ? COMPLETE_EXAMPLES : SHORT_EXAMPLES;
  const groups: ExampleGroup[] = examplesPerCause(d.games, per).map((c) => ({ key: c.key === 'mate' ? 'mate_cause' : c.key, title: say(c.label), total: c.total, examples: c.examples }));
  const analyzed = d.games.filter((p) => p.source === 'analise');
  const newest = (a: ProfileGame, b: ProfileGame): number => b.date.localeCompare(a.date);
  const heaviest = (a: ProfileGame, b: ProfileGame): number => b.decisive!.loss - a.decisive!.loss || newest(a, b);
  const findings = [d.base, ...d.others].filter((a): a is Finding => Boolean(a));
  const add = (key: string, title: string, total: number, examples: ProfileGame[], moves = false): void => {
    groups.push({ key, title, total, moves, examples: examples.slice(0, per) });
  };

  const unconverted = d.games.filter((p) => p.unconvertedAdvantage);
  add('advantage', say(msg('finding.advantage.title')), unconverted.length, analyzed.filter((p) => p.unconvertedAdvantage && p.decisive).sort(heaviest));

  // one moment per game, the newest games first
  add(
    'mate',
    say(msg('finding.mate.title')),
    d.games.reduce((s, p) => s + p.missedMates, 0),
    [...analyzed].sort(newest).flatMap((p) => (p.mateList?.[0] ? [at(p, p.mateList[0])] : [])),
    true,
  );
  // those whose best move has a name teach more, so they come before
  const wasted = analyzed.flatMap((p) => {
    const w = p.wastedList?.find((x) => x.motif) ?? p.wastedList?.[0];
    return w ? [{ game: at(p, w), named: Boolean(w.motif) }] : [];
  });
  add(
    'letgo',
    t('ui.letgo.title'),
    d.games.reduce((s, p) => s + (p.wastedList?.length ?? 0), 0),
    wasted.sort((a, b) => Number(b.named) - Number(a.named) || newest(a.game, b.game)).map((x) => x.game),
    true,
  );
  const taken = [...analyzed].sort(newest).flatMap((p) => {
    const c = p.takenList?.find((x) => x.motif) ?? p.takenList?.[0];
    return c?.number && c.san ? [{ game: at(p, { ply: c.ply, number: c.number, san: c.san }), named: Boolean(c.motif) }] : [];
  });
  add('taken', t('ui.strong.chances'), d.games.reduce((s, p) => s + (p.takenList?.length ?? 0), 0), taken.sort((a, b) => Number(b.named) - Number(a.named)).map((x) => x.game), true);

  for (const f of findings) {
    const ids = new Set(f.ids);
    const its = analyzed.filter((p) => ids.has(p.id) && p.decisive);
    if (f.id === 'opening') add('opening', say(f.title), f.ids.length, its.sort(heaviest));
    if (f.id === 'phase') {
      // the title says the moves of the phase ("21–30" or "31+"): only mistakes made inside it are shown
      const range = /(\d+)(?:[–-](\d+)|\+)/.exec(say(f.title));
      const from = Number(range?.[1] ?? 1);
      const to = range?.[2] ? Number(range[2]) : Infinity;
      add('phase', say(f.title), f.ids.length, its.filter((p) => parseInt(p.decisive!.number, 10) >= from && parseInt(p.decisive!.number, 10) <= to).sort(heaviest));
    }
  }
  return groups.filter((g) => g.examples.length > 0);
}

/** The words of the report that name a group of boards, each with the group it leads to. */
function linkLabels(d: ReportData, groups: ExampleGroup[]): [string, string][] {
  const has = new Set(groups.map((g) => g.key));
  const causes: [string, TextKey[]][] = [
    ['loose_piece', ['finding.cause.loose', 'ui.seeable.kind.loose_piece']],
    ['tactic', ['finding.cause.tactic', 'ui.seeable.kind.tactic']],
    ['mate_cause', ['finding.cause.mate', 'ui.seeable.kind.mate']],
    ['positional', ['finding.cause.positional', 'ui.seeable.kind.positional']],
    ['advantage', ['ui.gap.converted']],
    ['letgo', ['ui.gap.chances']],
    ['taken', ['ui.strong.chances']],
  ];
  const labels: [string, string][] = causes.flatMap(([key, keys]) => keys.map((k): [string, string] => [t(k), key]));
  const findings = [d.base, ...d.others].filter((a): a is Finding => Boolean(a));
  const byFinding: Partial<Record<Finding['id'], string>> = { advantage: 'advantage', mate: 'mate', phase: 'phase', opening: 'opening' };
  // "you lose games to a single mistake" leads to the first kind of mistake
  const first = groups.find((g) => ['loose_piece', 'tactic', 'mate_cause', 'positional'].includes(g.key))?.key;
  if (first) byFinding.oneMove = first;
  for (const f of findings) {
    const key = byFinding[f.id];
    if (key) labels.push([say(f.title), key]);
  }
  return labels.filter(([, key]) => has.has(key));
}

/** Turns each of those words, wherever it is written above the boards, into a link to the first board of its group. */
function linkToBoards(parts: HTMLElement[], labels: [string, string][]): void {
  for (const part of parts) {
    const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
    const found: [Text, string][] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? '').trim();
      const hit = labels.find(([label]) => text === label || text.startsWith(`${label}:`) || text.endsWith(`· ${label}`));
      if (hit && !node.parentElement?.closest('svg')) found.push([node as Text, hit[1]]);
    }
    for (const [node, key] of found) {
      const link = makeElement('a', 'rel-link', node.textContent ?? '');
      link.href = `#rel-g-${key}`;
      node.replaceWith(link);
    }
  }
}

/** The good habits in a few lines (the short report has no cards). */
function strengthsSection(d: ReportData): HTMLElement | undefined {
  const all = strengths(d.games);
  if (all.length === 0) return undefined;
  const sec = makeElement('section', 'rel-secao');
  const list = makeElement('ul', 'rel-lista');
  for (const s of all) {
    const li = makeElement('li');
    li.append(makeElement('span', undefined, t(`ui.strong.${s.id}` as TextKey)), document.createTextNode(`: ${Math.round((s.count / s.of) * 100)}%`));
    list.append(li);
  }
  sec.append(makeElement('h2', undefined, t('ui.strong.heading')), list);
  return sec;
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
    // when the move played was the best one (a chance taken) there is a single arrow, the green one
    const best = lance.bestUci === lance.uci;
    if (lance.bestUci && !best) formas.push(arrowButton(lance.bestUci, 'green'));
    formas.push(arrowButton(lance.uci, best ? 'green' : 'yellow'));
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

function examplesSection(causas: ExampleGroup[], detalhes: Map<string, GameDetail>, aDesenhar: (() => void)[]): HTMLElement {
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
    const heading = makeElement('h3', 'rel-causa', c.moves ? `${c.title} (${c.total})` : t('ui.report.cause_count', { cause: c.title, n: c.total }));
    heading.id = `rel-g-${c.key}`;
    sec.append(heading, ...cards);
  }
  if (!algum) sec.append(makeElement('p', 'hint', t('ui.report.no_examples')));
  return sec;
}

export async function openReport(d: ReportData): Promise<void> {
  const minha = ++generation;
  showingComplete = Boolean(d.complete);
  const corpo = $('relatorioCorpo');
  corpo.classList.remove('pagina-partida');
  $('relatorio').hidden = false;
  document.body.classList.add('com-relatorio');
  $('relatorioStatus').textContent = '';
  $('relatorio').scrollTop = 0;
  corpo.replaceChildren(makeElement('p', 'hint', t('ui.report.loading')));

  const causas = exampleGroups(d);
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
  const above = (d.complete ? screenSections(d) : [ratingSection(d), achados.length > 0 ? secAchados : undefined, strengthsSection(d)]).filter((x): x is HTMLElement => Boolean(x));
  const boards = examplesSection(causas, detalhes, aDesenhar);
  // only groups that did get a board can be pointed at
  linkToBoards(above, linkLabels(d, causas.filter((c) => boards.querySelector(`#rel-g-${c.key}`))));
  corpo.replaceChildren(cabecalho, ...above, boards, makeElement('p', 'rel-rodape', t('ui.report.footer')));
  // the board must be on the page (with a size) to be drawn
  for (const draw of aDesenhar) draw();
  ownArrowheads(corpo);
}

/** One game on a printable page: what the Games screen is showing, in the same window that prints the report. */
export function openGamePage(parts: HTMLElement[], draw: () => void): void {
  generation++;
  $('relatorioStatus').textContent = '';
  $('relatorio').hidden = false;
  document.body.classList.add('com-relatorio');
  $('relatorio').scrollTop = 0;
  const corpo = $('relatorioCorpo');
  corpo.classList.add('pagina-partida');
  corpo.replaceChildren(...parts);
  draw(); // the board must be on the page (with a size) to be drawn
  ownArrowheads(corpo);
}

/**
 * Every board names its arrowheads the same way, and the browser takes the first one in the document: the Games screen's,
 * which is hidden when printing, so the printed arrows lose their heads. The boards of the report get names of their own.
 */
function ownArrowheads(page: HTMLElement): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      for (const marker of page.querySelectorAll('marker[id]')) if (!marker.id.startsWith('rel-')) marker.id = `rel-${marker.id}`;
      for (const line of page.querySelectorAll('[marker-end]')) line.setAttribute('marker-end', line.getAttribute('marker-end')!.replace(/url\(#(?!rel-)/, 'url(#rel-'));
    }),
  );
}

function close(): void {
  generation++;
  $('relatorio').hidden = true;
  document.body.classList.remove('com-relatorio');
  $('relatorioCorpo').replaceChildren();
  $('relatorioCorpo').classList.remove('pagina-partida');
}

export function initReport(): void {
  $('relatorioFechar').addEventListener('click', close);
  $('relatorioImprimir').addEventListener('click', () => window.print());
  $('relatorioPdf').addEventListener('click', async () => {
    const status = $('relatorioStatus');
    status.textContent = '';
    try {
      const r = await window.api.report.pdf({ title: t('ui.report.pdf_title'), filter: 'PDF', complete: showingComplete });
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
