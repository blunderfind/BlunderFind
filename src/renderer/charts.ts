import { drawNextStepCard, GOAL_KEY } from './nextStepCard';
import { whatIf, type Scenario } from '../core/whatIf';
import { BLOW_GROUPS, GIFT_GROUPS, type Gift } from '../core/blow';
import { MOTIFS, type Motif } from '../core/motif';
import { gaps, strengths, type GapKind, type StrengthId } from '../core/strengths';
import { conceptMap, MASTERED_FROM, MIN_CHANCES, SUFFERED_WORK_SHARE, WORK_BELOW, type Concept, type ConceptState } from '../core/conceptMap';
import { WON_LIMIT } from '../core/resignation';
import { habitSquares } from '../core/habits';
import type { TextKey } from '../core/i18n';
import { aggregate, diagnose, filterGames, type Finding, type Aggregate, type ProfileFilter, type ProfileGame } from '../core/profile';
import { positionState } from '../core/questions';
import { ratingsByPace, type PaceRating } from '../core/rating';
import { openReport } from './report';
import { drawFullReport } from './fullReport';
import { $, decimal, makeElement, formatDate, mascot } from './ui';
import { onLanguageChange, say, showMoves, t } from './language';
import { NO_NAME } from '../core/profile';
import type { SeeableError } from '../core/seeable';

/** The Charts page: the general map of the user's game, with the main weak spot (the BASE) highlighted. */

let allGames: ProfileGame[] = [];
let onOpen: (id: string, ply: number, blind?: boolean) => void = () => undefined;
let onDeepen: (ids: string[]) => void = () => undefined;
let openFinding: string | undefined;

const ORIGINS: Record<string, string> = { lichess: 'Lichess', chesscom: 'Chess.com', lucas: 'Lucas Chess', blunderfind: 'BlunderFind' };
const originName = (k: string): string => ORIGINS[k] ?? (k === 'other' ? t('ui.source.other') : k);
const openingName = (n: string): string => (n === NO_NAME ? t('ui.charts.no_name') : n);

function filter(): ProfileFilter {
  const dias = Number($<HTMLSelectElement>('grPeriodo').value);
  let desde: string | undefined;
  if (dias > 0) {
    const d = new Date(Date.now() - dias * 86_400_000);
    desde = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }
  return {
    origin: $<HTMLSelectElement>('grOrigem').value || undefined,
    color: ($<HTMLSelectElement>('grCor').value || undefined) as ProfileFilter['color'],
    since: desde,
    opponent: $<HTMLInputElement>('grAdv').value || undefined,
    includeVariants: $<HTMLInputElement>('grVariantes').checked,
  };
}

function fillOrigins(): void {
  const sel = $<HTMLSelectElement>('grOrigem');
  const current = sel.value;
  const cont: Record<string, number> = {};
  for (const p of allGames) cont[p.origin] = (cont[p.origin] ?? 0) + 1;
  sel.replaceChildren(
    new Option(t('ui.charts.all_sources', { n: allGames.length }), ''),
    ...Object.keys(cont).map((k) => new Option(`${originName(k)} (${cont[k]})`, k)),
  );
  sel.value = [...sel.options].some((o) => o.value === current) ? current : '';
}

const SEVERITY_ORDER: Record<Finding['severity'], string> = { alta: 'sev-alta', media: 'sev-media', baixa: 'sev-baixa' };

/* ---------- another profile beside the current one ---------- */

const COMPARE_KEY = 'charts.compare';
let others: { id: string; name: string }[] = [];
let ownName = '';
let compareId = '';
/** games of the chosen profile; null while they are being read */
let compareGames: ProfileGame[] | null = null;

async function loadCompare(id: string): Promise<void> {
  compareId = id;
  localStorage.setItem(COMPARE_KEY, id);
  compareGames = null;
  if (!id) return;
  const games = await window.api.profile.compare(id);
  if (compareId === id) compareGames = games;
}

async function loadProfileList(): Promise<void> {
  const state = await window.api.profiles.state();
  const name = (p: { id: string; name: string }): string => (p.id === 'main' && p.name === 'Main' ? t('ui.profiles.main') : p.name);
  others = state.profiles.filter((p) => p.id !== state.current).map((p) => ({ id: p.id, name: name(p) }));
  const current = state.profiles.find((p) => p.id === state.current);
  ownName = current ? name(current) : '';
  const saved = localStorage.getItem(COMPARE_KEY) ?? '';
  compareId = others.some((p) => p.id === saved) ? saved : '';
  compareGames = null;
}

/** The chosen profile under the same color, period and variants (origin and opponent belong to this profile only). */
function compareFiltered(): ProfileGame[] | null {
  if (!compareId || !compareGames) return null;
  return filterGames(compareGames, { ...filter(), origin: undefined, opponent: undefined });
}

/** Header of the two columns of percentages: the current profile's name and the box that picks the other one. */
function compareHeader(): HTMLElement {
  const line = makeElement('div', 'comp-linha dupla cab');
  const own = makeElement('span', 'pc', ownName);
  own.title = ownName;
  const pick = document.createElement('select');
  pick.setAttribute('aria-label', t('ui.compare.pick'));
  pick.title = t('ui.compare.pick');
  pick.append(new Option(t('ui.compare.pick'), ''), ...others.map((p) => new Option(p.name, p.id)));
  pick.value = compareId;
  pick.disabled = Boolean(compareId) && !compareGames;
  pick.addEventListener('change', () => {
    const loading = loadCompare(pick.value);
    draw();
    void loading.then(draw);
  });
  line.append(makeElement('span'), makeElement('span'), own, pick);
  return line;
}

/** The cell of the other profile in one line: a dash when it has too few games for that number. */
function compareCell(value: number | undefined): HTMLElement {
  const text = !compareId ? '' : !compareGames ? '…' : value === undefined ? '—' : `${value}%`;
  return makeElement('span', 'pc outro', text);
}

/* ---------- o BASE ---------- */

function drawBase(achado: Finding | null, suficiente: boolean, n: number, amostra: number): void {
  const hero = $('baseHero');
  hero.replaceChildren();
  if (!achado) {
    hero.className = 'base-hero vazio';
    const bloco = makeElement('div');
    bloco.append(mascot(), makeElement('div', 'selo', t('ui.charts.base_badge')));
    bloco.append(
      makeElement(
        'h2',
        undefined,
        suficiente ? t('ui.charts.base_empty') : t('ui.charts.base_little', { n, min: amostra }),
      ),
    );
    hero.append(bloco);
    return;
  }
  hero.className = `base-hero ${SEVERITY_ORDER[achado.severity]}`;
  const esq = makeElement('div');
  esq.append(
    makeElement('div', 'selo', t('ui.charts.base_badge')),
    makeElement('div', 'numero', achado.number),
    makeElement('div', 'legenda', say(achado.caption)),
  );
  const dir = makeElement('div');
  dir.append(makeElement('h2', undefined, say(achado.title)), makeElement('p', 'frase', say(achado.sentence)));
  if (achado.composition && achado.composition.length > 0) {
    // what this weak spot is made of (e.g. of the single mistakes, how many were an undefended piece)
    const comp = makeElement('div', 'composicao');
    comp.append(makeElement('div', 'comp-titulo', t('ui.charts.what_happened', { n: achado.games })));
    const theirs = compareFiltered();
    let theirFinding: Finding | undefined;
    if (theirs) {
      const d = diagnose(theirs, aggregate(theirs));
      theirFinding = [d.base, ...d.others].find((f) => f?.id === achado.id) ?? undefined;
    }
    if (others.length > 0) comp.append(compareHeader());
    // a line that only the other profile has comes in too: here it counts zero and there is no list to open
    const mine = achado.composition;
    const onlyTheirs = (theirFinding?.composition ?? []).filter((x) => !mine.some((c) => c.label.id === x.label.id));
    for (const c of [...mine, ...onlyTheirs.map((x) => ({ ...x, percent: 0, ids: [] as string[] }))]) {
      const linha = makeElement('div', 'comp-linha');
      const trilha = makeElement('div', 'trilha');
      const enche = makeElement('div', 'enche');
      enche.style.width = `${c.percent}%`;
      trilha.append(enche);
      linha.append(
        makeElement('span', undefined, say(c.label)),
        trilha,
        makeElement('span', 'pc', `${c.percent}%`),
        arrowButton(say(c.label), () => showList(`causa:${c.label.id}`, say(c.label), c.ids, achado.id === 'notLost' ? 'final' : 'decisive')),
      );
      if (others.length > 0) {
        linha.classList.add('dupla');
        // lines with no case are left out of a finding: missing there means zero, a missing finding means no number
        linha.lastElementChild!.before(compareCell(theirFinding ? (theirFinding.composition?.find((x) => x.label.id === c.label.id)?.percent ?? 0) : undefined));
        if (c.ids.length === 0) linha.lastElementChild!.replaceWith(makeElement('span'));
      }
      comp.append(linha);
    }
    dir.append(comp);
  }
  const treino = makeElement('p', 'treino');
  treino.append(makeElement('b', undefined, t('ui.charts.what_to_do')), document.createTextNode(say(achado.training)));
  dir.append(treino);
  const ver = makeElement('button', 'ver', t('ui.charts.see_games', { n: achado.games }));
  ver.type = 'button';
  ver.addEventListener('click', () => showFindingGames(achado));
  dir.append(ver);
  hero.append(esq, dir);
}

/** The card announced on the band that opens the details: one per opening of the program, never the same as last time. */
let hookId: string | undefined;
let hookText: string | undefined;
const LAST_HOOK_KEY = 'charts.lastHook';

function chooseHook(): void {
  const cards = [...$('grOutros').children, ...$('grFaltas').children] as HTMLElement[];
  let chosen = cards.find((c) => c.dataset.hookId === hookId);
  if (!chosen && cards.length > 0) {
    const last = localStorage.getItem(LAST_HOOK_KEY);
    const fresh = cards.filter((c) => c.dataset.hookId !== last);
    const pool = fresh.length > 0 ? fresh : cards;
    chosen = pool[Math.floor(Math.random() * pool.length)]!;
    hookId = chosen.dataset.hookId!;
    localStorage.setItem(LAST_HOOK_KEY, hookId);
  }
  // the announced card comes first in its column
  chosen?.parentElement?.prepend(chosen);
  hookText = chosen?.dataset.hook;
  syncDetails();
}

function drawOthers(outros: Finding[]): void {
  $('grOutros').replaceChildren(
    ...outros.map((a) => {
      const c = makeElement('article', `achado ${SEVERITY_ORDER[a.severity]}`);
      const topo = makeElement('div', 'topo');
      topo.append(makeElement('span', 'n', a.number), makeElement('h3', undefined, say(a.title)));
      const ver = makeElement('button', 'ver', t('ui.charts.see_games', { n: a.games }));
      ver.type = 'button';
      ver.addEventListener('click', () => showFindingGames(a));
      c.append(topo, makeElement('p', undefined, say(a.sentence)), ver);
      c.dataset.hookId = a.id;
      c.dataset.hook = a.id === 'notLost' ? t('ui.side.hook_notlost', { n: a.games }) : t('ui.side.hook_card', { what: say(a.title) });
      return c;
    }),
  );
}

/** The green side, beside the weak spot: what the player already does well, in the same shape as the red one. */
function drawStrengths(games: ProfileGame[]): void {
  const hero = $('heroVerde');
  hero.replaceChildren();
  const pct = (s: { count: number; of: number }): number => Math.round((s.count / s.of) * 100);
  const found = strengths(games).sort((x, y) => y.count / y.of - x.count / x.of);
  const best = found[0];
  hero.hidden = !best;
  if (!best) return;
  const text: Record<StrengthId, { title: TextKey; sentence: TextKey }> = {
    chances: { title: 'ui.strong.chances', sentence: 'ui.strong.chances.text' },
    stronger: { title: 'ui.strong.stronger', sentence: 'ui.strong.stronger.text' },
    converted: { title: 'ui.strong.converted', sentence: 'ui.strong.converted.text' },
    clean: { title: 'ui.strong.clean', sentence: 'ui.strong.clean.text' },
  };
  const open = (s: (typeof found)[number]): void => showList(`strong-${s.id}`, t(text[s.id].title), s.ids, 'good');
  const top = makeElement('div');
  top.append(
    makeElement('div', 'selo', t('ui.strong.badge')),
    makeElement('div', 'numero', `${pct(best)}%`),
    makeElement('div', 'legenda', t(text[best.id].title)),
  );
  const rest = makeElement('div');
  rest.append(makeElement('h2', undefined, t('ui.strong.heading')), makeElement('p', 'frase', t(text[best.id].sentence, { n: best.count, of: best.of, pct: pct(best) })));
  const list = makeElement('div', 'composicao');
  list.append(makeElement('div', 'comp-titulo', t('ui.strong.list')));
  const theirGames = compareFiltered();
  const theirStrengths = theirGames ? strengths(theirGames) : [];
  if (others.length > 0) list.append(compareHeader());
  const onlyTheirs = others.length > 0 ? theirStrengths.filter((x) => !found.some((f) => f.id === x.id)) : [];
  // here there are too few games for these: a dash instead of a number, and no list
  for (const s of [...found, ...onlyTheirs.map((x) => ({ ...x, count: 0, of: 0, ids: [] as string[] }))]) {
    const line = makeElement('div', 'comp-linha');
    const track = makeElement('div', 'trilha');
    const fill = makeElement('div', 'enche');
    fill.style.width = s.of ? `${pct(s)}%` : '0';
    track.append(fill);
    const label = t(text[s.id].title);
    const line_label = makeElement('span', undefined, label);
    if (s.of) line_label.title = t(text[s.id].sentence, { n: s.count, of: s.of, pct: pct(s) });
    line.append(line_label, track, makeElement('span', 'pc', s.of ? `${pct(s)}%` : '—'), s.of ? arrowButton(label, () => open(s)) : makeElement('span'));
    if (others.length > 0) {
      const their = theirStrengths.find((x) => x.id === s.id);
      line.classList.add('dupla');
      line.lastElementChild!.before(compareCell(their ? pct(their) : undefined));
    }
    list.append(line);
  }
  const keep = makeElement('p', 'treino', t('ui.strong.keep'));
  const see = makeElement('button', 'ver', t('ui.charts.see_games', { n: best.ids.length }));
  see.type = 'button';
  see.addEventListener('click', () => open(best));
  rest.append(list, keep, see);
  hero.append(top, rest);
}

const percent = (n: number, of: number): number => (of > 0 ? Math.round((n / of) * 100) : 0);
const STATE_CLASS: Record<ConceptState, string> = { mastered: 'dominado', learning: 'aprendendo', needs_work: 'precisa', few_data: 'poucos' };
const conceptName = (id: Concept['id']): string => (id === 'loose_piece' ? t('ui.map.loose_piece') : t(`ui.motif.${id}`));
const conceptWhat = (id: Concept['id']): string => (id === 'loose_piece' ? t('ui.map.loose_piece.what') : t(`ui.motif.${id}.what`));

function svgElement(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

/** The concept map: the player in the middle, one node per idea colored by what they do with it, and one line each below. */
function drawConceptMap(games: ProfileGame[]): void {
  const box = $('grMapa');
  box.replaceChildren();
  const map = conceptMap(games);
  const any = map.some((c) => c.taken + c.missed + c.suffered > 0);
  $('grMapaCartao').hidden = !any;
  if (!any) return;
  box.append(makeElement('p', undefined, t('ui.map.intro')));
  const given = games.reduce((n, p) => n + (p.chances?.given ?? 0), 0);
  const kept = given - games.reduce((n, p) => n + (p.chances?.wasted ?? 0), 0);
  if (given > 0) box.append(makeElement('p', 'mapa-geral', t('ui.map.overall', { given, taken: kept, pct: percent(kept, given) })));

  const [W, H, rx, ry] = [560, 320, 200, 115];
  const svg = svgElement('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('ui.map.title') });
  const nodes = map.map((c, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / map.length;
    return { c, x: W / 2 + rx * Math.cos(angle), y: H / 2 + ry * Math.sin(angle) };
  });
  for (const n of nodes) svg.append(svgElement('line', { class: 'mapa-fio', x1: W / 2, y1: H / 2, x2: n.x, y2: n.y }));
  svg.append(svgElement('circle', { class: 'mapa-voce', cx: W / 2, cy: H / 2, r: 34 }), svgElement('text', { class: 'mapa-voce-texto', x: W / 2, y: H / 2 + 5 }, t('ui.map.you')));
  for (const n of nodes) {
    const g = svgElement('g', { class: `mapa-no ${STATE_CLASS[n.c.state]}` });
    g.append(
      svgElement('rect', { x: n.x - 74, y: n.y - 25, width: 148, height: 50, rx: 10 }),
      svgElement('text', { class: 'nome', x: n.x, y: n.y - 3 }, conceptName(n.c.id)),
      svgElement('text', { class: 'estado', x: n.x, y: n.y + 15 }, t(`ui.map.state.${n.c.state}`)),
    );
    svg.append(g);
  }
  box.append(svg);

  for (const c of map) {
    const row = makeElement('div', 'mapa-linha');
    const label = makeElement('div');
    label.append(makeElement('b', undefined, conceptName(c.id)), makeElement('small', undefined, conceptWhat(c.id)));
    const chances = c.taken + c.missed;
    const detail = makeElement('div');
    if (chances > 0) detail.append(makeElement('small', undefined, t('ui.map.line_chances', { n: chances, taken: c.taken, pct: percent(c.taken, chances), missed: c.missed })));
    detail.append(makeElement('small', undefined, t('ui.map.line_losses', { n: c.suffered, of: c.losses, pct: percent(c.suffered, c.losses) })));
    if (c.state === 'few_data') detail.append(makeElement('small', undefined, t('ui.map.few', { min: MIN_CHANCES })));
    const buttons = makeElement('div', 'mapa-botoes');
    const add = (kind: string, title: string, at: Map<string, number>): void => {
      const b = makeElement('button', 'secundario', `${title} (${at.size})`);
      b.type = 'button';
      b.disabled = at.size === 0;
      b.addEventListener('click', () => {
        showList(`map-${kind}-${c.id}`, `${conceptName(c.id)}: ${title}`, [...at.keys()], 'decisive', at);
        // the list opens above the map: bring it into view
        if (!$('grPartidasDoAchado').hidden) $('grPartidasDoAchado').scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
      buttons.append(b);
    };
    add('taken', t('ui.map.taken'), c.takenAt);
    add('missed', t('ui.map.missed'), c.missedAt);
    add('suffered', t('ui.map.suffered'), c.sufferedAt);
    detail.append(buttons);
    row.append(label, makeElement('span', `mapa-selo ${STATE_CLASS[c.state]}`, t(`ui.map.state.${c.state}`)), detail);
    box.append(row);
  }
  box.append(makeElement('p', 'hint melhora-nota', t('ui.map.legend', { mastered: Math.round(MASTERED_FROM * 100), work: Math.round(WORK_BELOW * 100), share: Math.round(SUFFERED_WORK_SHARE * 100), min: MIN_CHANCES })), makeElement('p', 'hint melhora-nota', t('ui.map.note')));
}

/** The red-to-green band between the two sides: a reason to open it, and what the click will do next. */
function syncDetails(): void {
  const open = !$('grDetalhes').hidden;
  const hook = hookText ?? t('ui.side.hook');
  $('btnDetalhes').replaceChildren(
    ...(open ? [] : [makeElement('span', 'gancho', hook)]),
    makeElement('span', 'acao', t(open ? 'ui.side.less' : 'ui.side.more')),
  );
  $('btnDetalhes').setAttribute('aria-expanded', String(open));
}

/** One card per habit with what was NOT done, split by the kind of mistake: it says what to study first. */
function drawGaps(games: ProfileGame[]): void {
  const title: Record<StrengthId, { title: TextKey; sentence: TextKey }> = {
    chances: { title: 'ui.gap.chances', sentence: 'ui.gap.chances.text' },
    converted: { title: 'ui.gap.converted', sentence: 'ui.gap.converted.text' },
    clean: { title: 'ui.gap.clean', sentence: 'ui.gap.clean.text' },
    stronger: { title: 'ui.gap.stronger', sentence: 'ui.gap.stronger.text' },
  };
  const kindName = (k: GapKind): string => (k === 'none' ? t('ui.gap.none') : t(`ui.seeable.kind.${k}`));
  $('grFaltas').replaceChildren(
    ...gaps(games).map((g) => {
      const card = makeElement('article', 'achado forte');
      const top = makeElement('div', 'topo');
      const name = t(title[g.id].title);
      top.append(makeElement('span', 'n', String(g.total)), makeElement('h3', undefined, name));
      card.append(top, makeElement('p', undefined, t(title[g.id].sentence, { n: g.total, of: g.of })));
      for (const k of g.kinds) {
        const share = Math.round((k.count / g.total) * 100);
        const line = makeElement('div', 'comp-linha');
        const track = makeElement('div', 'trilha');
        const fill = makeElement('div', 'enche');
        fill.style.width = `${share}%`;
        track.append(fill);
        const label = kindName(k.kind);
        line.append(
          makeElement('span', undefined, label),
          track,
          makeElement('span', 'pc', `${share}%`),
          arrowButton(label, () => showList(`gap-${g.id}-${k.kind}`, `${name} · ${label}`, k.ids, g.id === 'chances' ? 'good' : 'decisive', k.moments)),
        );
        card.append(line);
      }
      card.dataset.hookId = `gap-${g.id}`;
      card.dataset.hook = t('ui.side.hook_card', { what: `${g.total} ${name}` });
      return card;
    }),
  );
}

/** Fewest punished losses for the card to say something. */
const MIN_BLOWS = 10;

/** "Where the blow came from": on the piece just moved, elsewhere or on the king, with one question for each. */
function drawBlow(a: Aggregate): void {
  const box = $('grGolpe');
  box.replaceChildren();
  const total = a.blows.reduce((s, b) => s + b.n, 0);
  $('grGolpeCartao').hidden = total < MIN_BLOWS;
  if (total < MIN_BLOWS) return;
  const pct = (n: number): number => Math.round((n / total) * 100);
  box.append(makeElement('p', undefined, t('ui.blow.intro', { n: total })));
  for (const g of BLOW_GROUPS) {
    const name = t(`ui.blow.group.${g.id}`);
    const rows = a.blows.filter((b) => g.blows.includes(b.key));
    appendGroup(box, name, total, rows.map((b) => ({ label: t(`ui.blow.${b.key}`), n: b.n, open: () => showList(`blow-${b.key}`, `${name}: ${t(`ui.blow.${b.key}`)}`, b.ids, 'decisive') })));
  }
  appendNames(box, t('ui.motif.red', { n: a.motifs.found.reduce((s, m) => s + m.n, 0), total: a.motifs.replies }), a.motifs.found.map((m) => ({
    key: m.key,
    n: m.n,
    open: () => showList(`motif-${m.key}`, t(`ui.motif.${m.key}`), m.ids, 'decisive'),
  })));
  appendLooks(box, t('ui.blow.before'), [t('ui.blow.look.landed'), t('ui.blow.look.left'), t('ui.blow.look.check')], t('ui.blow.note'));
}

/** One group of the two "where" cards: its share of the total and one bar per line that has cases. */
function appendGroup(box: HTMLElement, name: string, total: number, rows: { label: string; n: number; open: () => void }[]): void {
  const pct = (n: number): number => Math.round((n / total) * 100);
  const head = makeElement('h4', undefined, name);
  head.append(makeElement('span', 'golpe-parte', `${pct(rows.reduce((s, r) => s + r.n, 0))}%`));
  box.append(head);
  for (const r of rows.filter((x) => x.n > 0)) {
    const line = makeElement('div', 'comp-linha');
    const track = makeElement('div', 'trilha');
    const fill = makeElement('div', 'enche');
    fill.style.width = `${pct(r.n)}%`;
    track.append(fill);
    line.append(makeElement('span', undefined, r.label), track, makeElement('span', 'pc', `${pct(r.n)}%`), arrowButton(`${name}: ${r.label}`, r.open));
    box.append(line);
  }
}

/** "Did it have a name?": the four classic tactics, each with what the word means, counted apart from the groups above. */
function appendNames(box: HTMLElement, intro: string, rows: { key: Motif; n: number; open: () => void }[]): void {
  const found = rows.reduce((s, r) => s + r.n, 0);
  box.append(makeElement('h4', 'golpe-nomes', t('ui.motif.title')), makeElement('p', undefined, intro));
  for (const r of rows) {
    const line = makeElement('div', 'comp-linha');
    const label = makeElement('span');
    label.append(makeElement('b', undefined, t(`ui.motif.${r.key}`)), makeElement('small', undefined, t(`ui.motif.${r.key}.what`)));
    const track = makeElement('div', 'trilha');
    const fill = makeElement('div', 'enche');
    fill.style.width = `${found ? Math.round((r.n / found) * 100) : 0}%`;
    track.append(fill);
    line.append(label, track, makeElement('span', 'pc', String(r.n)), r.n > 0 ? arrowButton(t(`ui.motif.${r.key}`), r.open) : makeElement('span'));
    box.append(line);
  }
  box.append(makeElement('p', 'hint melhora-nota', t('ui.motif.note')));
}

/** The yellow box (what to do next) and the small print. */
function appendLooks(box: HTMLElement, title: string, questions: string[], note: string): void {
  const looks = makeElement('div', 'golpe-olhar');
  const list = document.createElement('ol');
  list.append(...questions.map((q) => makeElement('li', undefined, q)));
  looks.append(makeElement('b', undefined, title), list);
  box.append(looks, makeElement('p', 'hint melhora-nota', note));
}

const giftName = (k: Gift): string => `${t(`ui.gift.group.${GIFT_GROUPS.find((g) => g.gifts.includes(k))!.id}`)}: ${t(`ui.gift.${k}`)}`;

/** "Where the gift was", the mirror on the green side: each line filters the list of chances let go, further down. */
function drawGift(games: ProfileGame[]): void {
  const box = $('grPresente');
  box.replaceChildren();
  const gifts = games.flatMap((p) => (p.wastedList ?? []).map((w) => w.gift)).filter((g): g is Gift => Boolean(g));
  const total = gifts.length;
  $('grPresenteCartao').hidden = total < MIN_BLOWS;
  if (total < MIN_BLOWS) return;
  box.append(makeElement('p', undefined, t('ui.gift.intro', { n: total })));
  const show = (k: Gift | Motif): void => {
    letGoGift = k;
    drawLetGo(currentGames);
    showStudy('chances');
    $('grEst').scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  for (const g of GIFT_GROUPS) {
    appendGroup(box, t(`ui.gift.group.${g.id}`), total, g.gifts.map((k) => ({ label: t(`ui.gift.${k}`), n: gifts.filter((x) => x === k).length, open: () => show(k) })));
  }
  const missed = games.flatMap((p) => p.wastedList ?? []).filter((w) => w.gift && w.gift !== 'gift_mate');
  appendNames(box, t('ui.motif.green', { n: missed.filter((w) => w.motif).length, total: missed.length }), MOTIFS.map((key) => ({ key, n: missed.filter((w) => w.motif === key).length, open: () => show(key) })));
  appendLooks(box, t('ui.gift.before'), [t('ui.gift.look.landed'), t('ui.gift.look.left'), t('ui.gift.look.attack')], t('ui.gift.note'));
}

/**
 * "What if" belongs to neither side: it goes to whichever column of the details is shorter, so the two stay level. The
 * heights only exist while the details are on screen.
 */
function placeWhatIf(): void {
  const card = $('grSe');
  const columns = [...$('grDetalhes').querySelectorAll<HTMLElement>('.coluna')];
  if (card.hidden || columns.length < 2 || columns[0]!.offsetHeight === 0) return;
  const own = card.offsetHeight + parseFloat(getComputedStyle(card).marginTop) + parseFloat(getComputedStyle(card).marginBottom);
  const [red, green] = columns.map((c) => c.offsetHeight - (card.parentElement === c ? own : 0));
  const shorter = red! <= green! ? columns[0]! : columns[1]!;
  if (card.parentElement !== shorter) shorter.append(card);
}

/** One card per side, under the big one of the same color; always from all the games, like the practice column. */
function drawNextStep(): void {
  const open = (id: string, ply: number): void => {
    returnTab = 'geral';
    onOpen(id, ply, true); // think first: the engine stays hidden until the player asks
  };
  drawNextStepCard($('grProximoVermelho'), allGames, 'red', open);
  drawNextStepCard($('grProximo'), allGames, 'green', open);
}

/** "What if you converted more?": the same numbers as the diagnosis, turned into a goal. */
function drawWhatIf(games: ProfileGame[]): void {
  const box = $('grSe');
  box.replaceChildren();
  const r = whatIf(games, Number(localStorage.getItem(GOAL_KEY)) || undefined);
  box.hidden = !r;
  if (!r) return;
  const pct = (n: number): string => `${Math.round(n * 100)}%`;
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const c of [t('ui.whatif.col.goal'), t('ui.whatif.col.conversion'), t('ui.whatif.col.score'), t('ui.whatif.col.strength')]) head.append(Object.assign(document.createElement('th'), { textContent: c }));
  const body = table.createTBody();
  for (const [label, s] of [[t('ui.whatif.today'), r.today], [t('ui.whatif.better'), r.better]] as [string, Scenario][]) {
    const tr = body.insertRow();
    for (const text of [label, pct(s.conversion), pct(s.score), `~${s.strength}`]) tr.insertCell().textContent = text;
  }
  // the goal row: the player picks the strength, and the choice is kept for the next time
  const goal = body.insertRow();
  const choice = document.createElement('select');
  choice.className = 'meta-forca';
  choice.append(...r.options.map((n) => new Option(String(n), String(n))));
  choice.value = String(r.target);
  choice.addEventListener('change', () => {
    localStorage.setItem(GOAL_KEY, choice.value);
    drawWhatIf(games);
    drawNextStep();
    placeWhatIf();
  });
  const wrap = makeElement('label', undefined, t('ui.whatif.goal'));
  wrap.append(' ', choice);
  goal.insertCell().append(wrap);
  const n = r.needed;
  for (const text of n ? [pct(n.conversion), pct(n.score), `~${n.strength}`] : ['–', '–', '–']) goal.insertCell().textContent = text;
  box.append(makeElement('h3', undefined, t('ui.whatif.title')), makeElement('p', undefined, t('ui.whatif.intro', { ahead: r.ahead, won: r.won, pct: pct(r.today.conversion) })), table);
  if (!r.needed) box.append(makeElement('p', undefined, t('ui.whatif.unreachable', { n: r.target })));
  box.append(makeElement('p', 'hint melhora-nota', t('ui.whatif.note')));
}

/** The games the screen shows now (with the filters), for the blocks that lead to a list. */
let currentGames: ProfileGame[] = [];

interface ListaAberta {
  key: string;
  title: string;
  ids: string[];
  mode: 'advantage' | 'decisive' | 'final' | 'good';
  /** where "Open" lands, when the list is about one precise move of each game */
  moments?: Map<string, number>;
}
/** The kind of a game's main mistake, the same four kinds of the "errors you could have seen" list. */
const mainKind = (p: ProfileGame): string => (p.decisive ? (p.decisive.mistakeType?.key ?? 'positional') : '');
/** How many rows a list shows ('10', '25', '50' or 'all'); the choice stays while the program is open. */
let listShown = '10';
/** The list that is open now on the page. */
let openList: ListaAberta | undefined;
/** The list the user left by clicking "Open": it is where "back" leads. */
let returnList: ListaAberta | undefined;
/** When the Charts page finishes drawing, it opens this list again (it is the "back" in progress). */
let reopen: ListaAberta | undefined;

/** Did the user reach the game through a list in the Charts and can go back to it? */
/** The tab the user left by clicking "Open" on the list of errors he could have seen: "back" leads to it. */
let returnTab: string | undefined;
let reopenTab: string | undefined;

export const hasReturn = (): boolean => returnList !== undefined || returnTab !== undefined;
/** Forgets the return (the user went to another part of the program). */
export function forgetReturn(): void {
  returnList = undefined;
  returnTab = undefined;
}
/** Prepares the return: after the Charts are shown, the same list reappears. */
export function prepareReturn(): void {
  reopen = returnList;
  reopenTab = returnTab;
  returnList = undefined;
  returnTab = undefined;
}

/** The "›" next to a number: leads to the list of the games that make it up. */
function arrowButton(que: string, ao: () => void): HTMLButtonElement {
  const b = makeElement('button', 'seta', '›');
  b.type = 'button';
  b.setAttribute('aria-label', t('ui.charts.see_these', { what: que }));
  b.title = t('ui.charts.see_these', { what: que });
  b.addEventListener('click', ao);
  return b;
}

/** Lists the games that make up a finding; clicking opens the game at the move that matters. */
function showFindingGames(a: Finding): void {
  showList(a.id, say(a.title), a.ids, a.id === 'advantage' ? 'advantage' : a.id === 'notLost' ? 'final' : 'decisive');
}

/** The position the engine saw at the end of a game, as a band id ('none' when there is no evaluation). */
const endBand = (p: ProfileGame): string => (p.resignation?.evalCp == null ? 'none' : positionState({ cp: p.resignation.evalCp }).id);

/**
 * Lists the games in `ids`, the newest first. In 'advantage' the "Open" lands on the move of greatest advantage; in
 * 'decisive', on the mistake that decided the game. Clicking the same block again closes the list.
 */
function showList(chave: string, titulo: string, ids: string[], modo: 'advantage' | 'decisive' | 'final' | 'good', moments?: Map<string, number>): void {
  const box = $('grPartidasDoAchado');
  if (openFinding === chave && !box.hidden) {
    box.hidden = true;
    openFinding = undefined;
    openList = undefined;
    return;
  }
  openFinding = chave;
  openList = { key: chave, title: titulo, ids, mode: modo, moments };
  box.hidden = false;
  box.className = 'cartao-graf lista-achado';
  box.replaceChildren(makeElement('h3', undefined, t('ui.charts.games_of_finding', { title: titulo, n: ids.length })));
  const porId = new Map(allGames.map((p) => [p.id, p]));
  // deepen only these games (the ones that matter most) with the app's engine: it brings the best move and the green
  // arrows
  const soAvaliacaoDoPgn = ids.filter((id) => porId.get(id)?.source === 'pgn');
  if (soAvaliacaoDoPgn.length > 0) {
    const aprofundar = makeElement('button', 'secundario', t('ui.charts.deepen_these', { n: soAvaliacaoDoPgn.length }));
    aprofundar.type = 'button';
    aprofundar.addEventListener('click', () => {
      onDeepen(soAvaliacaoDoPgn);
    });
    box.append(aprofundar);
  }
  // the list of the knight habit says when the knight left, instead of the worst moment of the game
  const knightList = chave.startsWith('habit:') && chave.endsWith(':knight');
  const tabela = document.createElement('table');
  const cab = tabela.createTHead().insertRow();
  for (const c of [t('ui.charts.col.date'), t('ui.charts.col.opponent'), t('ui.charts.col.result'), t('ui.charts.col.opening'), knightList ? t('ui.habits.col.knight') : modo === 'good' ? t('ui.remain.col.rating') : t('ui.charts.col.moment'), '']) cab.append(Object.assign(document.createElement('th'), { textContent: c }));
  const corpo = tabela.createTBody();
  const todasDaLista = ids.map((id) => porId.get(id)).filter((p): p is ProfileGame => Boolean(p)).sort((x, y) => y.date.localeCompare(x.date));
  // the filters of the list: by result, by the kind of the main mistake and (resignations) by the final position
  let faixa = '';
  let result = '';
  let kind = '';
  const showing = makeElement('p', 'hint');
  const draw = (): void => {
  corpo.replaceChildren();
  const filtered = todasDaLista.filter((x) => (faixa === '' || endBand(x) === faixa) && (result === '' || x.result === result) && (kind === '' || mainKind(x) === kind));
  const limit = listShown === 'all' ? filtered.length : Number(listShown);
  showing.textContent = t('ui.seeable.showing', { n: Math.min(limit, filtered.length), total: filtered.length });
  for (const p of filtered.slice(0, limit)) {
    const tr = corpo.insertRow();
    const ply = knightList && p.knightLeft ? p.knightLeft : moments?.has(p.id) ? moments.get(p.id)! : modo === 'good' ? 0 : modo === 'advantage' ? (p.peakPly ?? 0) : modo === 'final' ? (p.resignation?.ply ?? 0) : (p.decisive?.ply ?? 0);
    const momento =
      knightList
        ? p.knightLeft ? t('ui.habits.knight_left', { n: Math.ceil(p.knightLeft / 2) }) : t('ui.habits.knight_never')
        : modo === 'good'
        ? p.opponentElo === undefined ? '–' : String(p.opponentElo)
        : modo === 'final' && p.resignation
        ? `${t(p.resignation.evalCp !== null && p.resignation.evalCp >= WON_LIMIT && !p.resignation.declared ? 'ui.charts.ended_at' : 'ui.charts.resigned_at', { move: Math.ceil(p.resignation.ply / 2) })}${p.resignation.evalCp === null ? '' : ` · ${say(positionState({ cp: p.resignation.evalCp }))}`}`
        : modo === 'advantage' && p.peak !== null && p.peakMoveNumber !== null
        ? t('ui.charts.reached', { value: p.peak >= 1000 ? t('eval.mate_word') : `+${decimal(p.peak / 100, 1)}`, n: p.peakMoveNumber })
        : p.decisive
          ? `${p.decisive.number}${showMoves(p.decisive.san)} (−${decimal(p.decisive.loss / 100, 1)})`
          : '–';
    for (const text of [formatDate(p.date), p.opponent, { win: t('ui.charts.result.win'), loss: t('ui.charts.result.loss'), draw: t('ui.charts.result.draw'), unknown: '?' }[p.result], openingName(p.opening), momento]) {
      tr.insertCell().textContent = text;
    }
    const open = makeElement('button', 'amarelo', t('ui.charts.open'));
    open.type = 'button';
    open.addEventListener('click', () => {
      returnList = openList;
      const tab = $('grConteudo').dataset['mostra'];
      returnTab = tab === 'geral' ? undefined : tab;
      onOpen(p.id, ply);
    });
    tr.insertCell().append(open);
  }
  };
  const filters = makeElement('div', 'vistos-filtros');
  const addFilter = (label: string, options: [string, string][], value: string, change: (v: string) => void): void => {
    const select = document.createElement('select');
    select.append(...options.map(([v, text]) => new Option(text, v)));
    select.value = value;
    select.addEventListener('change', () => {
      change(select.value);
      draw();
    });
    const wrap = makeElement('label', undefined, label);
    wrap.append(' ', select);
    filters.append(wrap);
  };
  addFilter(t('ui.seeable.show'), [['10', '10'], ['25', '25'], ['50', '50'], ['all', t('ui.seeable.show_all')]], listShown, (v) => (listShown = v));
  const results = (['loss', 'draw', 'win'] as const).filter((r) => todasDaLista.some((p) => p.result === r));
  if (results.length > 1) {
    addFilter(t('ui.charts.col.result'), [['', t('ui.seeable.kind.all')], ...results.map((r): [string, string] => [r, `${t(`ui.charts.result.${r}`)} (${todasDaLista.filter((p) => p.result === r).length})`])], '', (v) => (result = v));
  }
  const kinds = (['loose_piece', 'tactic', 'mate', 'positional'] as const).filter((k) => todasDaLista.some((p) => mainKind(p) === k));
  if (kinds.length > 1) {
    addFilter(t('ui.seeable.kind'), [['', t('ui.seeable.kind.all')], ...kinds.map((k): [string, string] => [k, `${t(`ui.seeable.kind.${k}`)} (${todasDaLista.filter((p) => mainKind(p) === k).length})`])], '', (v) => (kind = v));
  }
  box.append(filters, showing);
  draw();
  if (modo === 'final') {
    // choose by the position the engine saw at the end: "winning", "better", "equal"...
    const contagem = new Map<string, number>();
    for (const p of todasDaLista) contagem.set(endBand(p), (contagem.get(endBand(p)) ?? 0) + 1);
    const seletor = makeElement('select', 'filtro-fim');
    seletor.setAttribute('aria-label', t('ui.charts.filter_end'));
    seletor.append(Object.assign(document.createElement('option'), { value: '', textContent: `${t('ui.charts.filter_end')}: ${t('ui.charts.filter_all')} (${todasDaLista.length})` }));
    for (const cp of [500, 200, 60, 0, -60, -200, -500]) {
      const f = positionState({ cp }).id;
      if (contagem.has(f)) seletor.append(Object.assign(document.createElement('option'), { value: f, textContent: `${say(positionState({ cp }))} (${contagem.get(f)})` }));
    }
    if (contagem.has('none')) seletor.append(Object.assign(document.createElement('option'), { value: 'none', textContent: `${t('ui.charts.filter_none')} (${contagem.get('none')})` }));
    seletor.addEventListener('change', () => {
      faixa = seletor.value;
      draw();
    });
    box.append(seletor);
  }
  box.append(tabela);
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- numbers and charts ---------- */

/** The rating gauge: an arc that fills up to the current rating (400–2400 scale), with the number in the middle. */
const RATING_MIN = 400;
const RATING_MAX = 2400;

function medidorDoRating(r: PaceRating): HTMLElement {
  const NS = 'http://www.w3.org/2000/svg';
  const ponto = (f: number): string => {
    const ang = Math.PI * (1 - f);
    return `${(100 + 80 * Math.cos(ang)).toFixed(1)} ${(100 - 80 * Math.sin(ang)).toFixed(1)}`;
  };
  const fracao = Math.min(1, Math.max(0, (r.current - RATING_MIN) / (RATING_MAX - RATING_MIN)));
  const arco = (de: number, ate: number, classe: string): SVGPathElement => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', classe);
    p.setAttribute('d', `M ${ponto(de)} A 80 80 0 0 1 ${ponto(ate)}`);
    return p;
  };
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 112');
  svg.setAttribute('class', 'medidor-svg');
  svg.append(arco(0, 1, 'medidor-fundo'));
  if (fracao > 0.01) svg.append(arco(0, fracao, 'medidor-cheio'));
  const num = document.createElementNS(NS, 'text');
  num.setAttribute('x', '100');
  num.setAttribute('y', '92');
  num.setAttribute('class', 'medidor-numero');
  num.textContent = String(r.current);
  svg.append(num);

  const box = makeElement('div', 'medidor');
  box.append(svg, makeElement('div', 'medidor-rotulo', t('ui.charts.rating.label', { rhythm: t(`ui.charts.rating.${r.pace}` as TextKey), site: originName(r.origin) })));
  if (r.antes !== undefined) {
    const d = r.current - r.antes;
    box.append(
      makeElement('div', 'medidor-var', d === 0 ? t('ui.charts.rating.same', { games: 30 }) : t('ui.charts.rating.change', { sign: d > 0 ? '+' : '−', n: Math.abs(d), games: 30 })),
    );
  }
  box.append(makeElement('div', 'hint', t('ui.charts.rating.games', { games: r.games, date: formatDate(r.currentDate) })));
  return box;
}

function drawRating(): void {
  const box = $('grRating');
  const ratings = ratingsByPace(allGames).slice(0, 3);
  box.hidden = ratings.length === 0;
  if (ratings.length === 0) return;
  const queue = makeElement('div', 'medidores');
  queue.append(...ratings.map(medidorDoRating));
  box.replaceChildren(makeElement('h3', undefined, t('ui.charts.rating.title')), queue, makeElement('p', 'hint', t('ui.charts.rating.note')));
}

function kpi(valor: string, rotulo: string, extra?: HTMLElement): HTMLElement {
  const k = makeElement('div', 'kpi');
  k.append(makeElement('div', 'v', valor), makeElement('div', 'r', rotulo));
  if (extra) k.append(extra);
  return k;
}

function barraVED(v: number, e: number, d: number): HTMLElement {
  const barra = makeElement('div', 'barra-ved');
  for (const [classe, n] of [['v', v], ['e', e], ['d', d]] as const) {
    const s = makeElement('span', classe);
    s.style.flexGrow = String(n);
    barra.append(s);
  }
  return barra;
}

function drawKpis(a: Aggregate): void {
  $('grKpis').replaceChildren(
    kpi(String(a.n), t('ui.charts.kpi.games'), barraVED(a.wins, a.draws, a.losses)),
    kpi(`${a.wins} · ${a.draws} · ${a.losses}`, t('ui.charts.kpi.wdl')),
    kpi(`${a.scoreRate}%`, t('ui.charts.kpi.score')),
    kpi(a.avgLoss === null ? '–' : `${a.avgLoss} cp`, t('ui.charts.kpi.avg_loss')),
    kpi(a.accuracy === null ? '–' : `${decimal(a.accuracy)}%`, t('ui.charts.kpi.accuracy')),
  );
}

/** The moves of each phase, in the order of `Agregado.fases`. */
const PHASES: [number, number][] = [[1, 10], [11, 20], [21, 30], [31, Infinity]];

function drawPhases(a: Aggregate): void {
  const box = $('grFases');
  const maximo = Math.max(1, ...a.phases.map((f) => f.avgLoss ?? 0));
  const pior = [...a.phases].sort((x, y) => (y.avgLoss ?? 0) - (x.avgLoss ?? 0))[0];
  box.replaceChildren(
    ...a.phases.map((f, i) => {
      const linha = makeElement('div', `linha-barra${f === pior && (f.avgLoss ?? 0) > 0 ? ' pior' : ''}`);
      const trilha = makeElement('div', 'trilha');
      const enche = makeElement('div', 'enche');
      enche.style.width = `${Math.round(((f.avgLoss ?? 0) / maximo) * 100)}%`;
      trilha.append(enche);
      linha.append(makeElement('span', undefined, t('ui.charts.phase_row', { phase: f.name })), trilha, makeElement('span', 'valor', f.avgLoss === null ? '–' : `${f.avgLoss} cp`));
      // the games in which the decisive mistake fell in this phase (moves are counted per player: 1–10, 11–20, 21–30,
      // 31+)
      const [de, ate] = PHASES[i] ?? [1, Infinity];
      const dela = currentGames.filter((p) => p.decisive && Math.ceil(p.decisive.ply / 2) >= de && Math.ceil(p.decisive.ply / 2) <= ate).map((p) => p.id);
      const titulo = t('ui.charts.games_phase', { phase: f.name });
      linha.append(dela.length > 0 ? arrowButton(titulo, () => showList(`fase:${i}`, titulo, dela, 'decisive')) : makeElement('span'));
      return linha;
    }),
    makeElement('p', 'hint', t('ui.charts.phase_hint')),
  );
}

function drawConversion(a: Aggregate): void {
  const box = $('grConversao');
  box.replaceChildren();
  if (a.advantage.games === 0) {
    box.append(makeElement('p', 'hint', t('ui.charts.conv_none')));
    return;
  }
  box.append(
    makeElement('div', 'conv-grande', `${a.advantage.rate}%`),
    makeElement('p', undefined, t('ui.charts.conv_text', { games: a.advantage.games, won: a.advantage.won, lost: a.advantage.games - a.advantage.won })),
    barraVED(a.advantage.won, 0, a.advantage.games - a.advantage.won),
    makeElement('p', 'hint', t('ui.charts.conv_mates', { total: a.mates.total, games: a.mates.games })),
  );
  if (a.chances.given > 0) {
    const pct = Math.round((a.chances.wasted / a.chances.given) * 100);
    box.append(makeElement('p', undefined, t('ui.charts.chances', { given: a.chances.given, wasted: a.chances.wasted, pct, games: a.chances.games })));
    const comPerdida = currentGames.filter((p) => (p.chances?.wasted ?? 0) > 0).map((p) => p.id);
    if (comPerdida.length > 0) {
      const verChances = makeElement('button', 'ver', t('ui.charts.chances_games', { n: comPerdida.length }));
      verChances.type = 'button';
      verChances.addEventListener('click', () => showList('chances', t('ui.charts.chances_title'), comPerdida, 'advantage'));
      box.append(verChances);
    }
  }
  const naoConvertidas = currentGames.filter((p) => p.unconvertedAdvantage).map((p) => p.id);
  if (naoConvertidas.length > 0) {
    const ver = makeElement('button', 'ver', t('ui.charts.see_games', { n: naoConvertidas.length }));
    ver.type = 'button';
    ver.addEventListener('click', () => showList('advantage', t('ui.charts.conversion'), naoConvertidas, 'advantage'));
    box.append(ver);
  }
}

/* ---------- errors you could have seen ---------- */

/** The period and the Maia level chosen on the card (empty = automatic), remembered between sessions. */
const SEEABLE_KEY = 'seeableChoice';
const seeableChoice: { from: string; to: string; level: string; shown: string } = (() => {
  try {
    return { from: '', to: '', level: '', shown: '10', ...(JSON.parse(localStorage.getItem(SEEABLE_KEY) ?? '{}') as object) };
  } catch {
    return { from: '', to: '', level: '', shown: '10' };
  }
})();
let maiaLevels: number[] | undefined;
let seeable: { key: string; level: number; errors: SeeableError[] } | undefined;
let seeableBusy = false;
/** which kind of mistake the list shows ('all' = every one) */
let seeableKind = 'all';

/** "2026.10.30" (PGN) to "2026-10-30" (date field); unknown parts become the first. */
const isoDate = (d: string): string => d.replace(/\./g, '-').replace(/\?\?/g, '01');

const analyzedGames = (): ProfileGame[] => currentGames.filter((p) => p.source === 'analise' && !p.fromFen);

/** With no date chosen: the three months up to the newest analyzed game. */
function seeablePeriod(): { from: string; to: string } {
  const newest = analyzedGames().map((p) => isoDate(p.date)).sort().pop() ?? '';
  let from = seeableChoice.from;
  if (!from && newest) {
    const d = new Date(`${seeableChoice.to || newest}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 3);
    from = d.toISOString().slice(0, 10);
  }
  return { from, to: seeableChoice.to || newest };
}

function seeableSelection(): ProfileGame[] {
  const { from, to } = seeablePeriod();
  return analyzedGames()
    .filter((p) => isoDate(p.date) >= from && isoDate(p.date) <= to)
    .sort((x, y) => y.date.localeCompare(x.date));
}

function choose(field: 'from' | 'to' | 'level' | 'shown', value: string): void {
  seeableChoice[field] = value;
  try {
    localStorage.setItem(SEEABLE_KEY, JSON.stringify(seeableChoice));
  } catch {
    /* without storage the choice only lasts until the app closes */
  }
  drawSeeable();
}

/** The Maia networks among the engines, for the level selector. */
async function loadMaiaLevels(): Promise<void> {
  const state = await window.api.engines.list();
  const levels = state.engines.filter((e) => e.family === 'maia').map((e) => Number(/\d{3,4}/.exec(e.name)?.[0] ?? 0));
  maiaLevels = [...new Set(levels.filter((n) => n > 0))].sort((a, b) => a - b);
  drawSeeable();
}

function seeableControls(): HTMLElement {
  const row = makeElement('div', 'vistos-filtros');
  const period = seeablePeriod();
  for (const field of ['from', 'to'] as const) {
    const label = makeElement('label', undefined, t(field === 'from' ? 'ui.seeable.from' : 'ui.seeable.to'));
    const input = document.createElement('input');
    input.type = 'date';
    input.value = period[field];
    input.addEventListener('change', () => choose(field, input.value));
    label.append(input);
    row.append(label);
  }
  const label = makeElement('label', undefined, t('ui.seeable.level'));
  const select = document.createElement('select');
  select.append(new Option(t('ui.seeable.auto'), ''), ...(maiaLevels ?? []).map((n) => new Option(`Maia ${n}`, String(n))));
  select.value = (maiaLevels ?? []).includes(Number(seeableChoice.level)) ? seeableChoice.level : '';
  select.addEventListener('change', () => choose('level', select.value));
  label.append(select);
  row.append(label);
  return row;
}

function drawSeeable(): void {
  if (!maiaLevels) {
    maiaLevels = [];
    void loadMaiaLevels();
  }
  const box = $('grVistos');
  const about = makeElement('p', 'hint', t('ui.seeable.explain'));
  about.title = t('ui.seeable.detail'); // the numbers are there for whoever wants them
  box.replaceChildren(about);
  if (analyzedGames().length === 0) {
    box.append(makeElement('p', 'hint', t('ui.seeable.no_games')));
    return;
  }
  box.append(seeableControls());
  const games = seeableSelection();
  if (games.length === 0) {
    box.append(makeElement('p', 'hint', t('ui.seeable.none_in_period')));
    return;
  }
  const key = `${seeableChoice.level}|${games.map((p) => p.id).join()}`;
  const button = makeElement('button', 'ver', t('ui.seeable.search', { n: games.length }));
  button.type = 'button';
  button.disabled = seeableBusy;
  const status = makeElement('p', 'hint');
  status.id = 'vistosAndamento';
  button.addEventListener('click', () => void searchNow(games, key));
  box.append(button, status);
  if (seeable?.key !== key) return;
  box.append(makeElement('p', undefined, t('ui.seeable.found', { n: seeable.errors.length, games: new Set(seeable.errors.map((e) => e.id)).size, level: seeable.level })));
  if (seeable.errors.length === 0) return;
  const byId = new Map(games.map((p) => [p.id, p]));
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const c of [t('ui.charts.col.date'), t('ui.charts.col.opponent'), t('ui.seeable.col.played'), t('ui.seeable.col.kind'), t('ui.seeable.col.best'), '']) head.append(Object.assign(document.createElement('th'), { textContent: c }));
  const body = table.createTBody();
  const kinds = ['loose_piece', 'tactic', 'mate', 'positional'] as const;
  const count = (k: string) => seeable!.errors.filter((e) => (e.kind ?? 'positional') === k).length;
  const kind = makeElement('label', undefined, t('ui.seeable.kind'));
  const kindChoice = document.createElement('select');
  kindChoice.append(new Option(`${t('ui.seeable.kind.all')} (${seeable.errors.length})`, 'all'), ...kinds.filter((k) => count(k) > 0).map((k) => new Option(`${t(`ui.seeable.kind.${k}`)} (${count(k)})`, k)));
  kindChoice.value = seeableKind !== 'all' && count(seeableKind) === 0 ? 'all' : seeableKind;
  kindChoice.addEventListener('change', () => {
    seeableKind = kindChoice.value;
    drawSeeable();
  });
  kind.append(' ', kindChoice);
  const sorted = seeable.errors.filter((e) => seeableKind === 'all' || (e.kind ?? 'positional') === seeableKind).sort((x, y) => (byId.get(y.id)?.date ?? '').localeCompare(byId.get(x.id)?.date ?? '') || x.ply - y.ply);
  const limit = seeableChoice.shown === 'all' ? sorted.length : Number(seeableChoice.shown) || 10;
  for (const e of sorted.slice(0, limit)) {
    const tr = body.insertRow();
    const game = byId.get(e.id);
    // the best move stays hidden here: the game opens in "annotate first", to think before seeing it
    for (const text of [formatDate(game?.date ?? ''), game?.opponent ?? '', `${e.number}${e.side === 'white' ? '.' : '...'}${showMoves(e.san)}`, t(`ui.seeable.kind.${e.kind ?? 'positional'}`)]) tr.insertCell().textContent = text;
    const best = tr.insertCell();
    const reveal = makeElement('button', undefined, t('ui.seeable.reveal'));
    reveal.type = 'button';
    reveal.addEventListener('click', () => best.replaceChildren(e.best));
    best.append(reveal);
    const open = makeElement('button', 'amarelo', t('ui.charts.open'));
    open.type = 'button';
    open.addEventListener('click', () => {
      returnTab = 'estudar';
      onOpen(e.id, e.ply, true);
    });
    tr.insertCell().append(open);
  }
  const amount = makeElement('label', undefined, t('ui.seeable.show'));
  const choice = document.createElement('select');
  choice.append(...['10', '25', '50'].map((n) => new Option(n, n)), new Option(t('ui.seeable.show_all'), 'all'));
  choice.value = ['10', '25', '50', 'all'].includes(seeableChoice.shown) ? seeableChoice.shown : '10';
  choice.addEventListener('change', () => choose('shown', choice.value));
  amount.append(' ', choice);
  const counter = makeElement('p', 'hint', t('ui.seeable.showing', { n: Math.min(limit, sorted.length), total: sorted.length }));
  const filters = makeElement('div', 'vistos-filtros');
  filters.append(kind, amount);
  box.append(filters, counter, table);
}

async function searchNow(games: ProfileGame[], key: string): Promise<void> {
  const ratings = games.map((p) => p.myElo).filter((r): r is number => Boolean(r)).sort((a, b) => a - b);
  seeableBusy = true;
  drawSeeable();
  $('vistosAndamento').textContent = t('ui.seeable.working', { done: 0, total: games.length });
  let problem = '';
  try {
    const result = await window.api.seeable.search(games.map((p) => ({ id: p.id, side: p.color })), Number(seeableChoice.level) || (ratings[ratings.length >> 1] ?? 1100));
    if (result) seeable = { key, level: result.level, errors: result.errors };
    else problem = t('ui.seeable.no_maia');
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e);
  }
  seeableBusy = false;
  drawSeeable();
  if (problem) $('vistosAndamento').textContent = problem;
}

/** The pace of play: how your moves and your serious mistakes divide by time spent (needs the clocks). */
function drawPace(a: Aggregate): void {
  const box = $('grRitmo');
  box.replaceChildren();
  const r = a.pace;
  if (r.measured === 0) {
    box.append(makeElement('p', 'hint', t('ui.charts.pace.none')));
    return;
  }
  const pct = (parte: number, total: number): number => (total ? Math.round((parte / total) * 100) : 0);
  const rapidosPct = pct(r.fast, r.measured);
  box.append(makeElement('p', undefined, t('ui.charts.pace.summary', { fast: rapidosPct, count: r.measured })));
  if (r.blunders >= 15) {
    const razao = r.fastBlunders / r.blunders / (r.fast / Math.max(1, r.measured));
    box.append(makeElement('p', 'hint', t(razao >= 1.3 ? 'ui.charts.pace.reading_fast' : 'ui.charts.pace.reading_even', { blunders: pct(r.fastBlunders, r.blunders) })));
  } else {
    box.append(makeElement('p', 'hint', t('ui.charts.pace.few')));
  }

  const tabela = document.createElement('table');
  tabela.className = 'tabela-graf';
  const cab = tabela.createTHead().insertRow();
  for (const c of [t('ui.charts.pace.col.time'), t('ui.charts.pace.col.moves'), t('ui.charts.pace.col.blunders'), t('ui.charts.pace.col.loss')]) {
    cab.append(Object.assign(document.createElement('th'), { textContent: c }));
  }
  const corpo = tabela.createTBody();
  const barra = (valor: number): HTMLElement => {
    const caixaBarra = makeElement('div', 'linha-barra');
    const trilha = makeElement('div', 'trilha');
    const enche = makeElement('div', 'enche');
    enche.style.width = `${valor}%`;
    trilha.append(enche);
    caixaBarra.append(trilha, makeElement('span', 'valor', `${valor}%`));
    return caixaBarra;
  };
  const f = r.bands;
  for (let i = 0; i < f.moves.length; i++) {
    const lances = f.moves[i] ?? 0;
    const tr = corpo.insertRow();
    tr.insertCell().textContent = t(`ui.charts.pace.bucket.${i}` as TextKey);
    tr.insertCell().append(barra(pct(lances, r.measured)));
    tr.insertCell().append(barra(pct(f.blunders[i] ?? 0, r.blunders)));
    tr.insertCell().textContent = lances ? `${Math.round((f.loss[i] ?? 0) / lances)} cp` : '–';
  }
  box.append(tabela, makeElement('p', 'hint', t('ui.charts.pace.caveat')));
}

/** "Are you improving?": the average loss and the serious mistakes per game, month by month, and a plain verdict. */
function drawImprovement(games: ProfileGame[]): void {
  const box = $('grMelhora');
  box.replaceChildren();
  const byMonth = new Map<string, ProfileGame[]>();
  for (const p of games) {
    if (p.avgLoss === null || p.moves < 12 || p.date.includes('?')) continue;
    const month = p.date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), p]);
  }
  const months = [...byMonth.entries()].filter(([, g]) => g.length >= 10).sort(([a], [b]) => a.localeCompare(b));
  if (months.length < 2) {
    box.append(makeElement('p', 'hint', t('ui.charts.better_needs')));
    return;
  }
  const mean = (g: ProfileGame[], f: (p: ProfileGame) => number) => g.reduce((s, p) => s + f(p), 0) / g.length;
  const avgRating = (g: ProfileGame[], field: 'myElo' | 'opponentElo'): string => {
    const v = g.map((p) => p[field]).filter((n): n is number => typeof n === 'number');
    return v.length >= 5 ? String(Math.round(v.reduce((s, n) => s + n, 0) / v.length)) : '–';
  };
  const loss = (g: ProfileGame[]) => mean(g, (p) => p.avgLoss ?? 0);
  // the last three months against the three before them
  const recent = months.slice(-3).flatMap(([, g]) => g);
  const before = months.slice(-6, -3).flatMap(([, g]) => g);
  if (before.length >= 30 && recent.length >= 30) {
    const change = (loss(recent) - loss(before)) / loss(before);
    const key = change <= -0.05 ? 'ui.charts.better_yes' : change >= 0.05 ? 'ui.charts.better_no' : 'ui.charts.better_same';
    box.append(makeElement('p', 'melhora-veredito', t(key, { recent: Math.round(loss(recent)), before: Math.round(loss(before)) })));
  }
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const c of [t('ui.charts.col.month'), t('ui.charts.col.games'), t('ui.charts.col.loss'), t('ui.charts.col.serious'), t('ui.charts.col.myrating'), t('ui.charts.col.opprating')]) head.append(Object.assign(document.createElement('th'), { textContent: c }));
  const body = table.createTBody();
  for (const [month, g] of months) {
    const tr = body.insertRow();
    for (const text of [month.replace('.', '/'), String(g.length), `${Math.round(loss(g))} cp`, decimal(mean(g, (p) => p.blunders), 2), avgRating(g, 'myElo'), avgRating(g, 'opponentElo')]) tr.insertCell().textContent = text;
  }
  box.append(table, makeElement('p', 'hint melhora-nota', t('ui.charts.better_note')), makeElement('p', 'hint melhora-nota', t('ui.charts.better_rating')));
  drawByStrength(box, games);
}

/** The loss by the strength of the opponent (the rating difference, game by game), like the site's own insights. */
function drawByStrength(box: HTMLElement, games: ProfileGame[]): void {
  const bands = [
    { key: 'ui.strength.much_weaker' as const, test: (d: number) => d <= -200 },
    { key: 'ui.strength.weaker' as const, test: (d: number) => d > -200 && d <= -50 },
    { key: 'ui.strength.similar' as const, test: (d: number) => d > -50 && d < 50 },
    { key: 'ui.strength.stronger' as const, test: (d: number) => d >= 50 && d < 200 },
    { key: 'ui.strength.much_stronger' as const, test: (d: number) => d >= 200 },
  ];
  const rated = games.filter((p) => p.avgLoss !== null && p.moves >= 12 && typeof p.myElo === 'number' && typeof p.opponentElo === 'number');
  if (rated.length < 30) return;
  box.append(makeElement('h4', undefined, t('ui.strength.title')));
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const c of [t('ui.strength.col.band'), t('ui.charts.col.games'), t('ui.strength.col.share'), t('ui.charts.col.loss'), t('ui.charts.col.serious')]) head.append(Object.assign(document.createElement('th'), { textContent: c }));
  const body = table.createTBody();
  for (const b of bands) {
    const g = rated.filter((p) => b.test((p.opponentElo as number) - (p.myElo as number)));
    const tr = body.insertRow();
    const cells = g.length
      ? [t(b.key), String(g.length), `${Math.round((g.length / rated.length) * 100)}%`, `${Math.round(g.reduce((s, p) => s + (p.avgLoss ?? 0), 0) / g.length)} cp`, decimal(g.reduce((s, p) => s + p.blunders, 0) / g.length, 2)]
      : [t(b.key), '0', '0%', '–', '–'];
    for (const text of cells) tr.insertCell().textContent = text;
  }
  box.append(table, makeElement('p', 'hint melhora-nota', t('ui.strength.note')));
}

/** "Chances you let go": the opponent made a clear mistake and my next move did not take advantage of it. */
let letGoShown = '10';
let letGoGift: Gift | Motif | '' = '';

function drawLetGo(games: ProfileGame[]): void {
  const box = $('grChances');
  box.replaceChildren();
  const every = games
    .flatMap((p) => (p.wastedList ?? []).map((w) => ({ p, w })))
    .sort((x, y) => y.p.date.localeCompare(x.p.date) || x.w.ply - y.w.ply);
  box.append(makeElement('p', 'hint', t('ui.letgo.explain')));
  const gifts = GIFT_GROUPS.flatMap((g) => g.gifts).filter((k) => every.some((x) => x.w.gift === k));
  const names = MOTIFS.filter((k) => every.some((x) => x.w.motif === k));
  const matches = (x: (typeof every)[number], k: string): boolean => x.w.gift === k || x.w.motif === k;
  if (letGoGift && !every.some((x) => matches(x, letGoGift))) letGoGift = '';
  const all = letGoGift ? every.filter((x) => matches(x, letGoGift)) : every;
  if (all.length === 0) {
    box.append(makeElement('p', undefined, t('ui.letgo.none')));
    return;
  }
  const limit = letGoShown === 'all' ? all.length : Number(letGoShown) || 10;
  const amount = makeElement('label', undefined, t('ui.seeable.show'));
  const choice = document.createElement('select');
  choice.append(...['10', '25', '50'].map((n) => new Option(n, n)), new Option(t('ui.seeable.show_all'), 'all'));
  choice.value = ['10', '25', '50', 'all'].includes(letGoShown) ? letGoShown : '10';
  choice.addEventListener('change', () => {
    letGoShown = choice.value;
    drawLetGo(currentGames);
  });
  amount.append(' ', choice);
  const filters = makeElement('div', 'vistos-filtros');
  filters.append(amount);
  if (gifts.length > 0) {
    const kind = makeElement('label', undefined, t('ui.gift.filter'));
    const select = document.createElement('select');
    const count = (k: string): number => every.filter((x) => matches(x, k)).length;
    select.append(
      new Option(`${t('ui.seeable.kind.all')} (${every.length})`, ''),
      ...names.map((k) => new Option(`${t(`ui.motif.${k}`)} (${count(k)})`, k)),
      ...gifts.map((k) => new Option(`${giftName(k)} (${count(k)})`, k)),
    );
    select.value = letGoGift;
    select.addEventListener('change', () => {
      letGoGift = select.value as Gift | Motif | '';
      drawLetGo(currentGames);
    });
    kind.append(' ', select);
    filters.append(kind);
  }
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const c of [t('ui.charts.col.date'), t('ui.charts.col.opponent'), t('ui.letgo.col.their'), t('ui.letgo.col.yours'), t('ui.seeable.col.best'), '']) head.append(Object.assign(document.createElement('th'), { textContent: c }));
  const body = table.createTBody();
  for (const { p, w } of all.slice(0, limit)) {
    const tr = body.insertRow();
    for (const text of [formatDate(p.date), p.opponent, w.given, `${w.number} ${showMoves(w.san)}`.trim()]) tr.insertCell().textContent = text;
    const best = tr.insertCell();
    if (w.best) {
      const reveal = makeElement('button', undefined, t('ui.seeable.reveal'));
      reveal.type = 'button';
      reveal.addEventListener('click', () => best.replaceChildren(w.best!));
      best.append(reveal);
    }
    const open = makeElement('button', 'amarelo', t('ui.charts.open'));
    open.type = 'button';
    open.addEventListener('click', () => {
      returnTab = 'estudar';
      onOpen(p.id, w.ply, true);
    });
    tr.insertCell().append(open);
  }
  box.append(
    makeElement('p', undefined, t('ui.letgo.found', { n: all.length, games: new Set(all.map((x) => x.p.id)).size })),
    filters,
    makeElement('p', 'hint', t('ui.seeable.showing', { n: Math.min(limit, all.length), total: all.length })),
    table,
  );
}

function drawEvolution(a: Aggregate): void {
  const box = $('grEvolucao');
  box.replaceChildren();
  const meses = a.porMes.filter((m) => m.games >= 3);
  if (meses.length < 2) {
    box.append(makeElement('p', 'hint', t('ui.charts.evolution_needs')));
    return;
  }
  const NS = 'http://www.w3.org/2000/svg';
  const L = 760;
  const A = 190;
  const margem = { e: 40, d: 16, t: 14, b: 26 };
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${L} ${A}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const x = (i: number) => margem.e + (i / (meses.length - 1)) * (L - margem.e - margem.d);
  const y = (v: number) => margem.t + (1 - v / 100) * (A - margem.t - margem.b);
  for (const v of [0, 50, 100]) {
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('class', 'eixo');
    l.setAttribute('x1', String(margem.e));
    l.setAttribute('x2', String(L - margem.d));
    l.setAttribute('y1', String(y(v)));
    l.setAttribute('y2', String(y(v)));
    svg.append(l);
    const rotulo = document.createElementNS(NS, 'text');
    rotulo.setAttribute('x', '4');
    rotulo.setAttribute('y', String(y(v) + 4));
    rotulo.textContent = `${v}%`;
    svg.append(rotulo);
  }
  const linha = document.createElementNS(NS, 'polyline');
  linha.setAttribute('class', 'linha');
  linha.setAttribute('points', meses.map((m, i) => `${x(i).toFixed(1)},${y(m.scoreRate).toFixed(1)}`).join(' '));
  svg.append(linha);
  meses.forEach((m, i) => {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('class', 'ponto');
    c.setAttribute('cx', x(i).toFixed(1));
    c.setAttribute('cy', y(m.scoreRate).toFixed(1));
    c.setAttribute('r', '4');
    const titulo = document.createElementNS(NS, 'title');
    titulo.textContent = t('ui.charts.evolution_point', { month: m.month, games: m.games, score: m.scoreRate, loss: m.avgLoss ?? '–' });
    c.append(titulo);
    svg.append(c);
    const mes = document.createElementNS(NS, 'text');
    mes.setAttribute('x', x(i).toFixed(1));
    mes.setAttribute('y', String(A - 8));
    mes.setAttribute('text-anchor', 'middle');
    mes.textContent = m.month.slice(2).replace('-', '/');
    svg.append(mes);
  });
  const g = makeElement('div', 'grafico-linha');
  g.append(svg);
  box.append(g, makeElement('p', 'hint', t('ui.charts.evolution_hint')));
}

function drawOpenings(a: Aggregate): void {
  const box = $('grAberturas');
  box.replaceChildren();
  const lista = a.openings.filter((l) => l.games >= 3).slice(0, 8);
  if (lista.length === 0) {
    box.append(makeElement('p', 'hint', t('ui.charts.openings_none')));
    return;
  }
  const tabela = document.createElement('table');
  tabela.className = 'tabela-graf';
  const cab = tabela.createTHead().insertRow();
  for (const c of [t('ui.charts.col.color'), t('ui.charts.col.opening'), t('ui.charts.col.games'), t('ui.charts.col.wdl'), '', '']) cab.append(Object.assign(document.createElement('th'), { textContent: c }));
  const corpo = tabela.createTBody();
  for (const l of lista) {
    const tr = corpo.insertRow();
    tr.insertCell().textContent = l.color === 'white' ? t('ui.play.white') : t('ui.play.black');
    tr.insertCell().textContent = openingName(l.name);
    tr.insertCell().textContent = String(l.games);
    tr.insertCell().textContent = `${l.wins} · ${l.draws} · ${l.losses}`;
    tr.insertCell().append(barraVED(l.wins, l.draws, l.losses));
    const nome = `${openingName(l.name)} (${l.color === 'white' ? t('ui.play.white') : t('ui.play.black')})`;
    const dela = currentGames.filter((p) => p.opening === l.name && p.color === l.color).map((p) => p.id);
    tr.insertCell().append(arrowButton(nome, () => showList(`abertura:${l.color}:${l.name}`, nome, dela, 'decisive')));
  }
  box.append(tabela);
}

function drawHabits(a: Aggregate): void {
  $('grManias').hidden = a.habits.length === 0;
  const box = $('grManiasTabela');
  box.replaceChildren();
  if (a.habits.length === 0) return;
  const table = document.createElement('table');
  table.className = 'tabela-graf';
  const head = table.createTHead().insertRow();
  for (const c of [t('ui.charts.col.color'), t('ui.habits.col.habit'), t('ui.habits.col.often'), t('ui.habits.col.with'), t('ui.habits.col.without'), '', '']) head.append(Object.assign(document.createElement('th'), { textContent: c }));
  const body = table.createTBody();
  for (const row of a.habits) {
    const [first = '', second = ''] = habitSquares(row.habit, row.color);
    const name =
      row.habit === 'knight' ? t('ui.habits.knight', { square: first })
      : row.habit === 'fianchetto' ? t('ui.habits.fianchetto', { square: second })
      : t('ui.habits.pawns', { a: first, b: second });
    const tr = body.insertRow();
    tr.insertCell().textContent = row.color === 'white' ? t('ui.play.white') : t('ui.play.black');
    tr.insertCell().textContent = name;
    tr.insertCell().textContent = t('ui.habits.often', { pct: Math.round((row.games / row.total) * 100), games: row.games, total: row.total });
    tr.insertCell().textContent = `${row.scoreWith}%`;
    tr.insertCell().textContent = `${row.scoreWithout}%`;
    tr.insertCell().textContent = t(!row.clear ? 'ui.habits.chance' : row.scoreWith > row.scoreWithout ? 'ui.habits.better' : 'ui.habits.worse');
    const title = `${name} (${row.color === 'white' ? t('ui.play.white') : t('ui.play.black')})`;
    const ids = currentGames.filter((p) => p.color === row.color && p.habits?.includes(row.habit)).map((p) => p.id);
    tr.insertCell().append(
      arrowButton(title, () => {
        showList(`habit:${row.color}:${row.habit}`, title, ids, 'decisive');
        if (!$('grPartidasDoAchado').hidden) $('grPartidasDoAchado').scrollIntoView({ block: 'start', behavior: 'smooth' });
      }),
    );
    const more = body.insertRow().insertCell();
    more.colSpan = head.cells.length;
    const pairs: [TextKey, [number, number] | null][] = [['ui.habits.opening', row.changes.opening], ['ui.habits.middle', row.changes.middle], ['ui.habits.early', row.changes.early]];
    const parts = pairs.flatMap(([key, p]) => (p ? [t(key, { a: p[0], b: p[1] })] : []));
    more.append(makeElement('p', 'hint', `${t('ui.habits.changes')} ${parts.join(' · ')}`));
    if (row.forked !== undefined) {
      // fewer than 1 game in 10: too rare to keep a piece waiting for it
      const rare = row.forked * 10 < row.games;
      more.append(makeElement('p', 'hint', t(rare ? 'ui.habits.fork_rare' : 'ui.habits.fork_often', { n: row.forked, total: row.games })));
    }
    if (row.tryWithout) {
      more.append(makeElement('p', undefined, t(row.habit === 'knight' ? 'ui.habits.try_knight' : 'ui.habits.try', { square: first })));
    }
  }
  box.append(table, makeElement('p', 'hint', t('ui.habits.note')));
}

/* ---------- page cycle ---------- */

function draw(): void {
  const filtered = filterGames(allGames, filter());
  currentGames = filtered;
  const a = aggregate(filtered);
  const diag = diagnose(filtered, a);
  $('grRelatorio').hidden = a.n === 0;
  $('grRelatorioCompleto').hidden = a.n === 0;
  // the games on screen against the analyzed ones the charts can use (variants and unknown results stay out)
  $('grContagem').textContent = a.n === allGames.length ? String(a.n) : t('ui.charts.count_of', { n: a.n, total: allGames.length });
  const empty = $('grVazio');
  const conteudo = $('grConteudo');
  if (allGames.length === 0) {
    empty.hidden = false;
    empty.replaceChildren(mascot(), t('ui.charts.empty_no_games'), makeElement('p', 'hint', t('ui.charts.empty_hint')));
    conteudo.hidden = true;
    return;
  }
  if (a.n === 0) {
    empty.hidden = false;
    empty.replaceChildren(mascot(), t('ui.charts.empty_filter'));
    conteudo.hidden = true;
    return;
  }
  empty.hidden = true;
  conteudo.hidden = false;
  drawBase(diag.base, diag.sufficient, a.n, diag.minimumSample);
  drawOthers(diag.others);
  drawStrengths(currentGames);
  drawWhatIf(currentGames);
  drawNextStep();
  drawGaps(currentGames);
  chooseHook();
  syncDetails();
  placeWhatIf();
  drawRating();
  drawConceptMap(currentGames);
  $('grPartidasDoAchado').hidden = true;
  openFinding = undefined;
  openList = undefined;
  drawKpis(a);
  drawPhases(a);
  drawBlow(a);
  drawGift(currentGames);
  drawConversion(a);
  drawSeeable();
  drawLetGo(currentGames);
  drawPace(a);
  drawImprovement(currentGames);
  drawEvolution(a);
  drawOpenings(a);
  drawHabits(a);
  drawFullReport($('grRelatorioAba'), currentGames, {
    openingName,
    list: (key, title, ids) => {
      showList(key, title, ids, 'decisive');
      if (!$('grPartidasDoAchado').hidden) $('grPartidasDoAchado').scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
    open: (id, ply) => {
      returnTab = 'relatorio';
      onOpen(id, ply);
    },
    closeList: () => {
      $('grPartidasDoAchado').hidden = true;
      openFinding = undefined;
      openList = undefined;
    },
  });
  showStudy();
}

/** "Mistakes to study" shows one card at a time. A card with too few cases loses its button. */
function showStudy(wanted = $('grConteudo').dataset['est']): void {
  const buttons = [...$('grEst').querySelectorAll<HTMLButtonElement>('button')];
  for (const b of buttons) b.hidden = $('grConteudo').querySelector<HTMLElement>(`section[data-est="${b.dataset['irEst']}"]`)!.hidden;
  const chosen = buttons.find((b) => b.dataset['irEst'] === wanted && !b.hidden) ?? buttons.find((b) => !b.hidden)!;
  $('grConteudo').dataset['est'] = chosen.dataset['irEst'];
  for (const b of buttons) {
    b.classList.toggle('ativa', b === chosen);
    b.setAttribute('aria-selected', String(b === chosen));
  }
}

export async function refreshCharts(): Promise<void> {
  $('grCarregando').hidden = false;
  $('grCarregando').textContent = t('ui.charts.loading');
  // indeterminate until the first real count arrives (a cached profile never sends one)
  const bar = $<HTMLProgressElement>('grProg');
  bar.removeAttribute('value');
  bar.hidden = false;
  try {
    allGames = await window.api.profile.games();
    await loadProfileList();
    // the screen does not wait for the other profile: its column fills in when it is ready
    if (compareId) void loadCompare(compareId).then(draw);
    fillOrigins();
    maiaLevels = undefined;
    draw();
    // the tab first: changing tabs closes the list
    if (reopenTab) {
      const tab = reopenTab;
      reopenTab = undefined;
      document.querySelector<HTMLButtonElement>(`#grAbas button[data-ir="${tab}"]`)?.click();
    }
    if (reopen) {
      const r = reopen;
      reopen = undefined;
      showList(r.key, r.title, r.ids, r.mode, r.moments);
    }
  } finally {
    $('grCarregando').hidden = true;
    $('grProg').hidden = true;
  }
}

export function initCharts(abrir: (id: string, ply: number, blind?: boolean) => void, aprofundar: (ids: string[]) => void): void {
  onOpen = abrir;
  onDeepen = aprofundar;
  const tabs = [...$('grAbas').querySelectorAll('button')];
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      $('grConteudo').dataset['mostra'] = tab.dataset['ir'];
      for (const other of tabs) {
        other.classList.toggle('ativa', other === tab);
        other.setAttribute('aria-selected', String(other === tab));
      }
      // a list of games opened from another tab would stay on top of this one
      $('grPartidasDoAchado').hidden = true;
      openFinding = undefined;
      openList = undefined;
    });
  }
  // also when the window or the tab changes the size of the columns
  new ResizeObserver(() => placeWhatIf()).observe($('grDetalhes'));
  $('btnDetalhes').addEventListener('click', () => {
    $('grDetalhes').hidden = !$('grDetalhes').hidden;
    syncDetails();
    placeWhatIf();
  });
  for (const b of $('grEst').querySelectorAll<HTMLButtonElement>('button')) {
    b.addEventListener('click', () => {
      // kept even before the cards are drawn (the "See the list" button of the Games screen comes here first)
      $('grConteudo').dataset['est'] = b.dataset['irEst'];
      showStudy();
      $('grPartidasDoAchado').hidden = true;
      openFinding = undefined;
      openList = undefined;
    });
  }
  const subs = [...$('grSub').querySelectorAll<HTMLButtonElement>('button')];
  $('grConteudo').dataset['sub'] = 'melhora';
  for (const sub of subs) {
    sub.addEventListener('click', () => {
      $('grConteudo').dataset['sub'] = sub.dataset['irSub'];
      for (const other of subs) {
        other.classList.toggle('ativa', other === sub);
        other.setAttribute('aria-selected', String(other === sub));
      }
    });
  }
  window.api.seeable.onProgress(({ done, total }) => {
    const status = document.getElementById('vistosAndamento');
    // a late count can arrive after the answer: it would stay on the screen as if the search were still running
    if (status && seeableBusy) status.textContent = t('ui.seeable.working', { done, total });
  });
  window.api.profile.onProgress(({ done, total }) => {
    const bar = $<HTMLProgressElement>('grProg');
    bar.max = total;
    bar.value = done;
    $('grCarregando').textContent = t('ui.charts.loading_n', { done, total });
  });
  for (const id of ['grOrigem', 'grCor', 'grPeriodo', 'grVariantes']) $(id).addEventListener('change', draw);
  $('grAdv').addEventListener('input', draw);
  const report = (complete: boolean) => () => {
    const a = aggregate(currentGames);
    const diag = diagnose(currentGames, a);
    void openReport({ games: currentGames, base: diag.base, others: diag.others, ratings: ratingsByPace(allGames), sourceName: originName, complete });
  };
  $('grRelatorio').addEventListener('click', report(false));
  $('grRelatorioCompleto').addEventListener('click', report(true));
  onLanguageChange(() => {
    if (allGames.length === 0) return;
    fillOrigins();
    draw();
  });
}
