import { fullReport, ACCURACY_STEP, MAX_ROWS, MIN_GAME_MOVES, MIN_OPENING_GAMES, type FullReport, type OpeningAccuracy } from '../core/fullReport';
import type { ProfileGame } from '../core/profile';
import type { TextKey } from '../core/i18n';
import { decimal, formatDate, makeElement } from './ui';
import { showMoves, t } from './language';

/** The "Report" tab of the Charts page: drawn only from the games on screen (the filters apply). */

export interface ReportActions {
  openingName: (name: string) => string;
  /** shows the list of games below the tabs */
  list: (key: string, title: string, ids: string[]) => void;
  /** opens one game at a half-move */
  open: (id: string, ply: number) => void;
  /** hides the list of games (it belongs to the sub tab being left) */
  closeList: () => void;
}

const QUALITY: { key: TextKey; color: string }[] = [
  { key: 'ui.rep.q.best', color: 'var(--q-bom)' },
  { key: 'ui.rep.q.good', color: '#7aa6c2' },
  { key: 'ui.rep.q.inaccuracy', color: 'var(--q-duvidoso)' },
  { key: 'ui.rep.q.mistake', color: '#e8833a' },
  { key: 'ui.rep.q.blunder', color: 'var(--q-gafe)' },
];

const percent = (x: number | null): string => (x === null ? '–' : `${decimal(x)}%`);
const colorName = (c: 'white' | 'black'): string => (c === 'white' ? t('ui.play.white') : t('ui.play.black'));

function card(title: string, ...children: Node[]): HTMLElement {
  const sec = makeElement('section', 'cartao-graf');
  sec.dataset['aba'] = 'relatorio';
  sec.append(makeElement('h3', undefined, title), ...children);
  return sec;
}

const hint = (text: string): HTMLElement => makeElement('p', 'hint', text);

function table(head: string[], rows: (string | Node)[][]): HTMLTableElement {
  const tabela = makeElement('table', 'tabela-graf');
  const top = tabela.createTHead().insertRow();
  for (const h of head) top.append(makeElement('th', undefined, h));
  const body = tabela.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const c of row) tr.insertCell().append(c);
  }
  return tabela;
}

function arrow(title: string, action: () => void): HTMLButtonElement {
  const b = makeElement('button', 'seta', '›');
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.addEventListener('click', action);
  return b;
}

/** A row of labelled vertical bars (value 0 to `max`). */
function bars(values: number[], labels: string[], titles: string[]): HTMLElement {
  const max = Math.max(1, ...values);
  const box = makeElement('div', 'rep-barras');
  values.forEach((v, i) => {
    const col = makeElement('div', 'rep-coluna');
    col.title = titles[i] ?? '';
    const bar = makeElement('div', 'rep-barra');
    bar.style.height = `${Math.round((v / max) * 100)}%`;
    const track = makeElement('div', 'rep-trilho');
    track.append(bar);
    col.append(track, makeElement('span', 'rep-rotulo', labels[i] ?? ''));
    box.append(col);
  });
  return box;
}

function overview(r: FullReport): HTMLElement {
  const kpis = makeElement('div', 'kpis');
  for (const [value, label] of [
    [percent(r.bestPct), t('ui.rep.kpi.best')],
    [percent(r.topPct), t('ui.rep.kpi.top')],
    [percent(r.blunderPct), t('ui.rep.kpi.blunder')],
    [String(r.moves), t('ui.rep.kpi.moves')],
  ] as const) {
    const k = makeElement('div', 'kpi');
    k.append(makeElement('div', 'v', value), makeElement('div', 'r', label));
    kpis.append(k);
  }
  const total = Math.max(1, r.moves);
  const stripe = makeElement('div', 'rep-faixa');
  const legend = makeElement('ul', 'rep-legenda');
  QUALITY.forEach((q, i) => {
    const n = r.quality[i] ?? 0;
    const part = makeElement('span');
    part.style.flexGrow = String(n);
    part.style.background = q.color;
    stripe.append(part);
    const li = makeElement('li');
    const dot = makeElement('i');
    dot.style.background = q.color;
    li.append(dot, `${t(q.key)}: ${percent(Math.round((n / total) * 1000) / 10)} (${n})`);
    legend.append(li);
  });
  return card(t('ui.rep.moves_title'), kpis, stripe, legend, hint(t('ui.rep.moves_note')));
}

function distribution(r: FullReport): HTMLElement {
  return card(
    t('ui.rep.histogram_title'),
    bars(
      r.histogram,
      r.histogram.map((_, i) => (i % 2 === 0 ? String(i * ACCURACY_STEP) : '')),
      r.histogram.map((n, i) => t('ui.rep.histogram_tip', { from: i * ACCURACY_STEP, to: (i + 1) * ACCURACY_STEP, n })),
    ),
  );
}

function duration(r: FullReport): HTMLElement {
  const slices = r.duration.me.map((_, i) => `${i * 10}–${(i + 1) * 10}%`);
  return card(
    t('ui.rep.duration_title'),
    table(
      [t('ui.rep.col.slice'), t('ui.rep.col.you'), t('ui.rep.col.opponents'), t('ui.rep.col.difference')],
      slices.map((s, i) => {
        const me = r.duration.me[i] ?? null;
        const them = r.duration.opponent[i] ?? null;
        const diff = me === null || them === null ? '–' : `${me >= them ? '+' : '−'}${decimal(Math.abs(me - them))}`;
        return [s, percent(me), percent(them), diff];
      }),
    ),
    hint(t('ui.rep.duration_note')),
  );
}

function months(r: FullReport): HTMLElement {
  return card(
    t('ui.rep.months_title'),
    table(
      [t('ui.rep.col.month'), t('ui.charts.col.games'), t('ui.charts.kpi.accuracy'), t('ui.rep.kpi.best'), t('ui.rep.kpi.blunder'), '1–10', '11–20', '21–30', '31+'],
      r.months.slice(-MAX_ROWS).map((m) => [m.month, String(m.games), percent(m.accuracy), percent(m.bestPct), percent(m.blunderPct), ...m.phaseLoss.map((x) => (x === null ? '–' : String(x)))]),
    ),
    hint(t('ui.rep.months_note')),
  );
}

function openings(r: FullReport, a: ReportActions): HTMLElement {
  const block = (titleKey: TextKey, list: OpeningAccuracy[]): Node[] => {
    if (list.length === 0) return [];
    return [
      makeElement('h4', undefined, t(titleKey)),
      table(
        [t('ui.charts.col.color'), t('ui.charts.col.opening'), t('ui.charts.col.games'), t('ui.charts.kpi.accuracy'), ''],
        list.map((o) => {
          const name = `${a.openingName(o.name)} (${colorName(o.color)})`;
          return [colorName(o.color), a.openingName(o.name), String(o.games), percent(o.accuracy), arrow(name, () => a.list(`rep-op:${o.color}:${o.name}`, name, o.ids))];
        }),
      ),
    ];
  };
  const blocks = [...block('ui.rep.openings_most', r.openings.most), ...block('ui.rep.openings_best', r.openings.best), ...block('ui.rep.openings_worst', r.openings.worst)];
  return card(t('ui.rep.openings_title'), ...blocks, hint(t('ui.rep.openings_note', { n: MIN_OPENING_GAMES })));
}

function endings(r: FullReport, a: ReportActions): HTMLElement {
  return card(
    t('ui.rep.endings_title'),
    table(
      [t('ui.rep.col.ending'), t('ui.charts.col.games'), t('ui.charts.col.wdl'), t('ui.charts.kpi.accuracy'), ''],
      r.endings.map((e) => {
        const name = t(`ui.rep.ending.${e.type}` as TextKey);
        return [name, String(e.games), `${e.wins} · ${e.draws} · ${e.losses}`, percent(e.accuracy), arrow(name, () => a.list(`rep-end:${e.type}`, name, e.ids))];
      }),
    ),
    hint(t('ui.rep.endings_note')),
  );
}

function extremes(r: FullReport, a: ReportActions): HTMLElement {
  const block = (titleKey: TextKey, list: ProfileGame[]): Node[] => [
    makeElement('h4', undefined, t(titleKey)),
    table(
      [t('ui.rep.col.date'), t('ui.rep.col.opponent'), t('ui.charts.col.opening'), t('ui.charts.kpi.accuracy'), ''],
      list.map((p) => [formatDate(p.date), p.opponent, a.openingName(p.opening), percent(p.accuracy === null ? null : Math.round(p.accuracy * 10) / 10), arrow(t('ui.rep.open_game'), () => a.open(p.id, 0))]),
    ),
  ];
  return card(t('ui.rep.games_title'), ...block('ui.rep.games_best', r.bestGames), ...block('ui.rep.games_worst', r.worstGames), hint(t('ui.rep.games_note', { n: MIN_GAME_MOVES })));
}

function repeated(r: FullReport, a: ReportActions): HTMLElement {
  if (r.repeated.length === 0) return card(t('ui.rep.repeated_title'), hint(t('ui.rep.repeated_none')));
  return card(
    t('ui.rep.repeated_title'),
    hint(t('ui.rep.repeated_note', { n: r.repeatedTotal, shown: r.repeated.length })),
    table(
      [t('ui.charts.col.color'), t('ui.rep.col.move'), t('ui.charts.col.games'), t('ui.rep.q.blunder'), ''],
      r.repeated.map((s) => {
        const move = `${s.number} ${showMoves(s.san)}`;
        return [colorName(s.color), move, String(s.games), String(s.blunders), arrow(t('ui.rep.open_game'), () => a.open(s.id, s.ply))];
      }),
    ),
  );
}

type SubTab = 'moves' | 'repeated' | 'months' | 'openings' | 'games';
/** The sub tab stays the same when the page is drawn again (a filter or the language changed). */
let current: SubTab = 'moves';

/** The cards of the "your moves" sub tab, the only part of the Report tab that goes to the printed report. */
export function moveCards(games: ProfileGame[]): HTMLElement[] {
  const r = fullReport(games);
  if (r.measured === 0) return [];
  return [overview(r), distribution(r), duration(r)];
}

export function drawFullReport(box: HTMLElement, games: ProfileGame[], actions: ReportActions): void {
  const r = fullReport(games);
  if (r.measured === 0) {
    box.replaceChildren(card(t('ui.rep.moves_title'), hint(t('ui.rep.none'))));
    return;
  }
  const cards: Record<SubTab, HTMLElement[]> = {
    moves: [overview(r), distribution(r), duration(r)],
    repeated: [repeated(r, actions)],
    months: [months(r)],
    openings: [openings(r, actions), endings(r, actions)],
    games: [extremes(r, actions)],
  };
  const tabs = makeElement('div', 'abas abas-prog');
  tabs.setAttribute('role', 'tablist');
  const content = makeElement('div');
  const buttons = (Object.keys(cards) as SubTab[]).map((key) => {
    const b = makeElement('button', 'aba', t(`ui.rep.sub.${key}` as TextKey));
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => {
      current = key;
      actions.closeList();
      show();
    });
    return { key, b };
  });
  const show = (): void => {
    for (const { key, b } of buttons) {
      b.classList.toggle('ativa', key === current);
      b.setAttribute('aria-selected', String(key === current));
    }
    content.replaceChildren(...cards[current]);
  };
  tabs.append(...buttons.map((x) => x.b));
  box.replaceChildren(tabs, content);
  show();
}
