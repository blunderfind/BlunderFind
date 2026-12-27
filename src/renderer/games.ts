import { openGamePage } from './report';
import { refreshProfiles } from './profiles';
import { Chessground } from '@lichess-org/chessground';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type {
  Annotation, Evaluation, Config, GameDetail, Tag, QueueState, MoveDetail, ImportResult, GameSummary, Variation, VariationMove,
} from '../shared/api';
import { openingAt } from '../core/openings';
import { moverEvaluation, summarizeGame, type CriticalMove, type FullSummary, type SideSummary } from '../core/report';
import { materialFromFen } from '../core/material';
import type { TextKey, Param, Msg } from '../core/i18n';
import { Chess } from 'chess.js';
import { $, decimal, makeElement, formatDate, showMaterial, type PositionRequest } from './ui';
import { onLanguageChange, say, message, showMoves, t, translateText } from './language';
import { tagDescription, tagName } from './tags';
import { pickRecent } from '../core/selection';
import { drawNextStepCard } from './nextStepCard';
import { monthOfDate, passes, NO_PACE } from '../core/preview';
import { pickInPreview } from './preview';
import { questionsForMove, howMuchWorse, positionState, stateArrow } from '../core/questions';
import { evaluationForSide, classify } from '../core/evaluation';
import { criticalForDeepening, deepVerdict } from '../core/deep';
import { parallelAnalyses } from '../core/parallel';
import { looksLikeEngine } from '../core/engineName';
import { cleanPastedPgn } from '../core/pasteClean';
import { withoutYou } from '../core/neutral';
import { hintFor } from '../core/hint';
import { judgeTry, solved } from '../core/tryMove';
import type { Continuation, ForcingLine } from '../core/analysis';
import type { SeeableError } from '../core/seeable';

type Tabuleiro = ReturnType<typeof Chessground>;

const ORIGINS: Record<string, string> = {
  lichess: 'Lichess',
  chesscom: 'Chess.com',
  lucas: 'Lucas Chess',
  blunderfind: 'BlunderFind',
};
const ORIGIN_ORDER = ['lichess', 'chesscom', 'lucas', 'blunderfind', 'other'];
const originName = (k: string): string => ORIGINS[k] ?? (k === 'other' ? t('ui.source.other') : k);

const NAG_SYMBOL: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };

/** My games (the ones the statistics and the analysis are about). The studies live apart, in allStudies. */
let allGames: GameSummary[] = [];
let allStudies: GameSummary[] = [];
/** The Games screen shows my games or, in the Studies mode, the author-annotated games to read. */
let studyMode = false;
const findGame = (pred: (p: GameSummary) => boolean): GameSummary | undefined => allGames.find(pred) ?? allStudies.find(pred);
const listed = (): GameSummary[] => (studyMode ? allStudies : allGames);
let selected: string | undefined;
let detail: GameDetail | undefined;
let ply = 0;
/** When the board shows a position inside a variation (an author's "what if"): the line, where we are, and how to go back. */
let varState: { line: VariationMove[]; index: number; back: () => void } | undefined;
const varButtons = new WeakMap<VariationMove, HTMLButtonElement>();
let board: Tabuleiro | undefined;
let orientation: 'white' | 'black' = 'white';
let config: Config | undefined;
let queue: QueueState | undefined;

/* analysis time: measured at each analyzed position and remembered between sessions */
const CHAVE_MS = 'msPorPosicao';
let msPerPosition: number | undefined = (() => {
  try {
    const v = Number(localStorage.getItem(CHAVE_MS));
    return v > 0 ? v : undefined;
  } catch {
    return undefined;
  }
})();
/** the last progress seen for each game under analysis (several can run at the same time) */
const ticks = new Map<string, { done: number; t: number }>();
/** games I asked to analyze that have not finished yet (to estimate the time left) */
let toAnalyze = new Set<string>();

/**
 * Measures the time per position of each engine in progress. With several games together it is the time of EACH one.
 */
function measureTime(estado: QueueState): void {
  const agora = performance.now();
  for (const a of estado.activeOnes) {
    const antes = ticks.get(a.id);
    // the 1st interval includes opening the engine; we only measure between positions already under way
    if (antes && a.done > antes.done && antes.done >= 1) {
      let ms = (agora - antes.t) / (a.done - antes.done);
      // a pause (a busy computer, a hidden window) must not send the estimate into the clouds
      if (msPerPosition) ms = Math.min(ms, msPerPosition * 3);
      msPerPosition = msPerPosition ? msPerPosition * 0.7 + ms * 0.3 : ms;
    }
    if (!antes || a.done !== antes.done) ticks.set(a.id, { done: a.done, t: agora });
  }
  for (const id of [...ticks.keys()]) if (!estado.activeOnes.some((a) => a.id === id)) ticks.delete(id);
}

/** How many games the program will analyze together (the same rule as the main process). */
const plannedParallel = (): number => (config ? parallelAnalyses(config, navigator.hardwareConcurrency || 2) : 1);

function rememberTime(): void {
  if (!msPerPosition) return;
  try {
    localStorage.setItem(CHAVE_MS, String(Math.round(msPerPosition)));
  } catch {
    // no storage: the estimate only lasts for this session
  }
}

function duration(posicoes: number, simultaneas = plannedParallel()): string | undefined {
  if (!msPerPosition) return undefined;
  const min = (posicoes * msPerPosition) / 60000 / Math.max(1, simultaneas);
  if (min < 1) return t('ui.eta.less_than_min');
  return min >= 120 ? t('ui.eta.hours', { n: min / 60 }) : t('ui.eta.min', { n: Math.round(min) });
}

const positionsOf = (id: string): number => (findGame((p) => p.id === id)?.plies ?? 0) + 1;

/** Whoever receives the "play from this position" request (the Play screen). */
let onPlayFromHere: (p: PositionRequest) => void = () => undefined;
export function setOnPlayFromHere(f: (p: PositionRequest) => void): void {
  onPlayFromHere = f;
}

/** Called when the Settings change (player names, engine...). */
export function setConfig(c: Config): void {
  config = c;
}

const isMe = (nome: string): boolean => {
  const n = nome.trim().toLowerCase();
  return Boolean(config?.myNames.some((m) => m.toLowerCase() === n));
};

/**
 * Is this move the opponent's? Only known when exactly one of the players is me (by the names in Settings); otherwise
 * nothing is treated as the opponent's and the texts stay as they are.
 */
function isRivalMove(l: MoveDetail): boolean {
  const r = findGame((p) => p.id === selected);
  if (!r) return false;
  const euBrancas = isMe(r.white);
  if (euBrancas === isMe(r.black)) return false;
  return (l.side === 'white') !== euBrancas;
}

/** The comment of an opponent's move, without the "you" of the app's own comment. */
function rivalComment(l: MoveDetail): string | undefined {
  const nag = l.nags.find((n) => n === 6 || n === 2 || n === 4);
  let frases: string[] = [];
  if (l.missedMate !== undefined) frases = [t('comment.rival_missed_mate', { n: l.missedMate, san: l.san })];
  else if (nag) frases = [t(nag === 6 ? 'comment.rival_inaccuracy' : nag === 2 ? 'comment.rival_mistake' : 'comment.rival_blunder', { san: l.san })];
  if (frases.length > 0 && l.best) frases.push(t('comment.best_was', { best: l.best }));
  return frases.length > 0 ? frases.join(' ') : undefined;
}

/** Is nobody in this game me? Then there is no "you": the texts name the side instead ("White", "Black"). */
function nobodyIsMe(): boolean {
  const r = findGame((p) => p.id === selected);
  return Boolean(r) && !isMe(r!.white) && !isMe(r!.black);
}

/** A text of the app, with "you" replaced by the side that moved when nobody in the game is me. */
const speak = (m: Msg, side: 'white' | 'black'): Msg => (nobodyIsMe() ? withoutYou(m, side) : m);

/** Turns the board to your side when you played Black. */
function orientationFor(r?: GameSummary): 'white' | 'black' {
  return r && isMe(r.black) && !isMe(r.white) ? 'black' : 'white';
}

const isCritical = (l: MoveDetail): boolean => Boolean(l.comment?.includes('★')) || l.nags.includes(4);

/* ---------- evaluation ---------- */

/** Fraction of "White's advantage" from 0 to 1 (the same logistic curve as Lichess). */
function whiteSide(a?: Evaluation): number {
  if (!a) return 0.5;
  if (a.mate !== undefined) return a.mate > 0 ? 1 : a.mate < 0 ? 0 : 0.5;
  const cp = a.cp ?? 0;
  return 0.5 + 0.5 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function evaluationText(a?: Evaluation): string {
  if (!a) return '';
  if (a.end === 'mate') return t('eval.checkmate');
  if (a.end === 'stalemate') return t('eval.stalemate');
  if (a.mate !== undefined) return `${a.mate < 0 ? '−' : '+'}#${Math.abs(a.mate)}`;
  const cp = a.cp ?? 0;
  return `${cp < 0 ? '−' : '+'}${decimal(Math.abs(cp) / 100, 2)}`;
}

/* ---------- lista ---------- */

/** Shows or hides the bar under the notice: a real count when the total is known, hidden when the work is over. */
function noticeProgress(done: number, total: number): void {
  const bar = $<HTMLProgressElement>('avisoProg');
  bar.max = total;
  bar.value = done;
  bar.hidden = total <= 0 || done >= total;
}

function notice(texto: string, erro = false): void {
  const el = $('aviso');
  el.textContent = texto;
  el.classList.toggle('erro', erro);
  el.hidden = false;
}

function showImport(r: ImportResult): void {
  $('avisoProg').hidden = true;
  const partes = [t('ui.import.new', { count: r.added })];
  if (r.duplicates) partes.push(t('ui.import.duplicate', { count: r.duplicates }));
  if (r.failures.length) partes.push(t('ui.import.failed', { count: r.failures.length }));
  if (r.tooShort) partes.push(t('ui.import.short', { count: r.tooShort }));
  if (r.filteredOut) partes.push(t('ui.import.filtered', { count: r.filteredOut }));
  let msg = t('ui.import.done', { parts: partes.join(', ') });
  if (r.read === 0) msg = t('ui.import.none');
  if (r.warnings?.length) msg += t('ui.import.ambiguous', { list: r.warnings.join('; ') });
  const primeiro = r.failures[0];
  if (primeiro) msg += t('ui.import.first_problem', { n: primeiro.index, reason: translateText(primeiro.reason) });
  notice(msg, r.read === 0 || r.failures.length > 0);
}

/** My result in the game, by the names in Settings; null when none (or both) of the names plays in it. */
function myResult(p: GameSummary): 'win' | 'loss' | 'draw' | null {
  if (p.example) return null; // an example is not my game: out of the homework and the filters
  const euBrancas = isMe(p.white);
  const euPretas = isMe(p.black);
  if (euBrancas === euPretas) return null;
  if (p.result === '1/2-1/2') return 'draw';
  if (p.result === '1-0') return euBrancas ? 'win' : 'loss';
  if (p.result === '0-1') return euPretas ? 'win' : 'loss';
  return null;
}

const withoutTag = (p: GameSummary): boolean => (p.tags?.length ?? 0) === 0;

function filtered(): GameSummary[] {
  const termo = $<HTMLInputElement>('busca').value.trim().toLowerCase();
  const origem = $<HTMLSelectElement>('filtroOrigem').value;
  const meu = $<HTMLSelectElement>('filtroMeu').value;
  if (studyMode) {
    // the studies are searched by their title and players; the filters of "my games" do not apply
    return allStudies.filter((p) => !termo || `${p.title ?? ''} ${p.white} ${p.black}`.toLowerCase().includes(termo));
  }
  return allGames.filter((p) => {
    if (origem !== 'todas' && p.origin !== origem) return false;
    if (termo && !`${p.white} ${p.black}`.toLowerCase().includes(termo)) return false;
    if (meu === 'todas') return true;
    const r = myResult(p);
    if (meu === 'tarefa') return r === 'loss' && withoutTag(p);
    if (meu === 'derrotas') return r === 'loss';
    if (meu === 'vitorias') return r === 'win';
    return r === 'draw';
  });
}

/** The "homework": how many of my losses have not received a label yet. */
function updateHomework(): void {
  if (!$('painelVazio').hidden) void refreshToday();
  const derrotas = allGames.filter((p) => myResult(p) === 'loss');
  const pending = derrotas.filter(withoutTag);
  const box = $('tarefaCasa');
  box.hidden = derrotas.length === 0;
  if (derrotas.length === 0) return;
  const feitas = derrotas.length - pending.length;
  $('tarefaTexto').textContent = pending.length
    ? t('ui.homework.progress', { n: Math.min(3, pending.length), left: pending.length })
    : t('ui.homework.done', { total: derrotas.length });
  $<HTMLProgressElement>('tarefaProg').value = Math.round((feitas / derrotas.length) * 100);
  $<HTMLButtonElement>('btnProximaDerrota').disabled = pending.length === 0;
}

/* ---------- with no game open: the red side (middle column) and the green side (third column) ---------- */

const DONE_KEY = 'desafiosFeitos';
const DAY_KEY = 'desafioDia';

function readJson<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

let challenge: { id: string; ply: number } | undefined;

let preparingStep = false;
let stepAgain = false;

/** "Do this next" on top of each side. It needs the profile of all the games, so only one request runs at a time. */
async function refreshNextStep(): Promise<void> {
  if (preparingStep) {
    stepAgain = true;
    return;
  }
  preparingStep = true;
  $('colPreparando').hidden = !$('colProximo').hidden || !$('colProximoVermelho').hidden || allGames.every((p) => p.example);
  try {
    const profile = await window.api.profile.games();
    const start = (id: string, at: number): void => void open(id, at).then(() => setBlind(true)).then(tryAnother);
    drawNextStepCard($('colProximoVermelho'), profile, 'red', start);
    drawNextStepCard($('colProximo'), profile, 'green', start);
  } catch {
    $('colProximo').hidden = true; // the other cards are still useful
    $('colProximoVermelho').hidden = true;
  } finally {
    $('colPreparando').hidden = true;
    preparingStep = false;
    if (stepAgain) {
      stepAgain = false;
      void refreshNextStep();
    }
  }
}

async function refreshToday(): Promise<void> {
  void refreshNextStep();
  let found: SeeableError[] = [];
  try {
    found = await window.api.seeable.saved();
  } catch {
    // no list yet: only the other cards show
  }
  const byId = new Map(allGames.map((p) => [p.id, p]));
  found = found.filter((e) => byId.has(e.id)).sort((a, b) => `${a.id}|${a.ply}`.localeCompare(`${b.id}|${b.ply}`));
  $('textoVistos').textContent = found.length ? t('ui.today.seen_some', { n: found.length }) : t('ui.today.seen_none');
  const done = new Set(readJson<string[]>(DONE_KEY, []));
  const left = found.filter((e) => !done.has(`${e.id}|${e.ply}`));
  const card = $('cartaoDesafio');
  if (left.length === 0) {
    challenge = undefined;
    card.hidden = true;
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const saved = readJson<{ date: string; key: string }>(DAY_KEY, { date: '', key: '' });
  let pick = saved.date === today ? left.find((e) => `${e.id}|${e.ply}` === saved.key) : undefined;
  if (!pick) {
    const seed = [...today].reduce((n, c) => n + c.charCodeAt(0) * 7, 0);
    pick = left[seed % left.length]!;
    localStorage.setItem(DAY_KEY, JSON.stringify({ date: today, key: `${pick.id}|${pick.ply}` }));
  }
  challenge = { id: pick.id, ply: pick.ply };
  $('textoDesafio').textContent = t('ui.today.challenge_text', { date: formatDate(byId.get(pick.id)?.date ?? ''), n: pick.number });
  card.hidden = false;
}

async function takeChallenge(): Promise<void> {
  if (!challenge) return;
  const { id, ply: at } = challenge;
  const done = new Set(readJson<string[]>(DONE_KEY, []));
  done.add(`${id}|${at}`);
  localStorage.setItem(DONE_KEY, JSON.stringify([...done]));
  await open(id, at);
  await setBlind(true);
  tryAnother();
}

/** Closes the game and goes back to the cards. */
function closeGame(): void {
  if (blind) void setBlind(false);
  lockBoard();
  selected = undefined;
  detail = undefined;
  $('areaPartida').hidden = true;
  $('painelPartida').hidden = true;
  $('painelVazio').hidden = false;
  refreshZen();
  drawList();
  void refreshToday();
}

/** Opens the next loss without a label after the one that is open (goes back to the start if the list ends). */
function nextLoss(): void {
  const alvo = allGames.filter((p) => myResult(p) === 'loss' && withoutTag(p));
  if (alvo.length === 0) return;
  const current = alvo.findIndex((p) => p.id === selected);
  const seguinte = alvo.find((p, i) => i > current && p.id !== selected) ?? alvo[0]!;
  chosenTab = 'notas';
  void open(seguinte.id);
}

function drawOriginFilter(): void {
  const sel = $<HTMLSelectElement>('filtroOrigem');
  const current = sel.value || 'todas';
  const cont: Record<string, number> = {};
  for (const p of allGames) cont[p.origin] = (cont[p.origin] ?? 0) + 1;
  sel.replaceChildren(
    new Option(t('ui.games.all_sources', { n: allGames.length }), 'todas'),
    ...ORIGIN_ORDER.filter((k) => cont[k]).map((k) => new Option(`${originName(k)} (${cont[k]})`, k)),
  );
  sel.value = [...sel.options].some((o) => o.value === current) ? current : 'todas';
}

const shortName = (nome: string): string => (nome.length > 22 ? `${nome.slice(0, 21)}…` : nome);

/** Switches the Games screen between my games and the studies (author-annotated games to read). */
export function setStudyMode(on: boolean): void {
  if (studyMode === on) return;
  studyMode = on;
  if (selected) closeGame();
  $('viewPartidas').classList.toggle('modo-estudo', on);
  const titulo = $('viewPartidas').querySelector<HTMLElement>('h2 [data-i18n]');
  if (titulo) {
    titulo.dataset['i18n'] = on ? 'ui.studies.title' : 'ui.games.title';
    titulo.textContent = t(on ? 'ui.studies.title' : 'ui.games.title');
  }
  const vazia = $('vazia').querySelector<HTMLElement>('p[data-i18n]');
  if (vazia) {
    vazia.dataset['i18n'] = on ? 'ui.studies.empty' : 'ui.games.empty';
    vazia.textContent = t(on ? 'ui.studies.empty' : 'ui.games.empty');
  }
  drawList();
}

function drawList(): void {
  $('total').textContent = String(listed().length);
  $('vazia').hidden = listed().length > 0 || !loadedList;
  refreshSides();
  const lista = $('listaPartidas');
  lista.replaceChildren(
    ...filtered().map((p) => {
      const minha = myResult(p);
      const li = makeElement('li', `item${p.id === selected ? ' ativo' : ''}${minha ? ` r-${minha}` : ''}`);
      li.dataset['id'] = p.id;
      const l1 = makeElement('div', 'l1');
      l1.append(makeElement('span', 'nomes', studyMode && p.title ? p.title : `${p.white} – ${p.black}`), makeElement('span', 'res', p.result));
      const l2 = makeElement('div', 'l2', studyMode
        ? `${p.title ? `${p.white} – ${p.black} · ` : ''}${/^\d{4}\.\?\?/.test(p.date) ? p.date.slice(0, 4) : formatDate(p.date)} · ${t('ui.games.moves_count', { count: Math.ceil(p.plies / 2) })}`
        : `${formatDate(p.date)} · ${t('ui.games.moves_count', { count: Math.ceil(p.plies / 2) })} · ${originName(p.origin)}`);
      if (studyMode) {
        // nothing about analysis here: a study is read, not analyzed
      } else if (p.analyzed) l2.append(makeElement('span', 'etq', t('ui.games.badge.analyzed')));
      else if (p.evals > 0) l2.append(makeElement('span', 'etq', t('ui.games.badge.pgn_eval')));
      if (p.example) {
        const e = makeElement('span', 'etq variante', t('ui.games.badge.example'));
        e.title = t('ui.games.badge.example.tip');
        l2.append(e);
      }
      if (p.fromFen && !studyMode) {
        const v = makeElement('span', 'etq variante', t('ui.games.badge.variation'));
        v.title = t('ui.games.badge.variation.tip');
        l2.append(v);
      }
      li.append(l1, l2);
      const tags = p.tags ?? [];
      if (tags.length) {
        const linha = makeElement('div', 'etiquetas');
        for (const etiqueta of tags.slice(0, 2)) linha.append(makeElement('span', 'etq tag', shortName(tagName(etiqueta))));
        if (tags.length > 2) linha.append(makeElement('span', 'etq tag', `+${tags.length - 2}`));
        li.append(linha);
      }
      li.addEventListener('click', () => void open(p.id));
      return li;
    }),
  );
  lista.querySelector('.item.ativo')?.scrollIntoView({ block: 'nearest' });
}

/** The first list has not arrived yet (the library may be being updated): do not show "no games" before that. */
let loadedList = false;

export async function refreshGames(): Promise<void> {
  const todas = await window.api.list();
  allGames = todas.filter((p) => !p.study);
  allStudies = todas.filter((p) => p.study);
  loadedList = true;
  refreshProfiles();
  drawOriginFilter();
  drawList();
  updateAnalysisButtons();
  updateHomework();
}

/** After importing ChessLog: new list, new labels, new names. */
export async function reloadAll(): Promise<void> {
  config = await window.api.config.get();
  tagsList = await window.api.annotations.tags();
  await refreshGames();
}

/* ---------- etiquetas e notas ---------- */

let tagsList: Tag[] = [];
let notesTimer: ReturnType<typeof setTimeout> | undefined;

function notesNotice(texto: string): void {
  const el = $('notasSalvo');
  el.textContent = texto;
  clearTimeout(notesTimer);
  if (texto) notesTimer = setTimeout(() => (el.textContent = ''), 1800);
}

async function saveAnnotation(parcial: Partial<Annotation>): Promise<void> {
  if (!selected || !detail) return;
  try {
    const nova = await window.api.annotations.save(selected, parcial);
    detail.annotation = nova;
    const resumo = findGame((p) => p.id === selected);
    if (resumo) {
      resumo.tags = nova.tags;
      resumo.hasNotes = Boolean(nova.notes.trim() || nova.ttt);
    }
    drawList();
    updateHomework();
    drawChips(nova);
    updateSuggestion();
    notesNotice(t('ui.saved'));
  } catch (e) {
    notesNotice(t('ui.not_saved', { reason: message(e) }));
  }
}

function drawChips(a: Annotation): void {
  $('chipsEtiquetas').replaceChildren(
    ...tagsList.map((e) => {
      const b = makeElement('button', a.tags.includes(e.name) ? 'ativa' : undefined, tagName(e.name));
      b.type = 'button';
      b.title = tagDescription(e);
      b.addEventListener('click', () => {
        const current = detail?.annotation?.tags ?? [];
        const novas = current.includes(e.name) ? current.filter((x) => x !== e.name) : [...current, e.name];
        void saveAnnotation({ tags: novas });
      });
      return b;
    }),
  );
}

/**
 * The label the program suggests for this game, discovered from the decisive mistake (what the player did not see).
 */
let currentSuggestion: { tag: string; move: string; reason: Msg } | undefined;

function updateSuggestion(): void {
  const box = $('sugestaoEtiqueta');
  const s = currentSuggestion;
  box.hidden = !s;
  if (!s) return;
  const aplicada = detail?.annotation?.tags.includes(s.tag) ?? false;
  const resumo = t('ui.suggestion.move', { move: s.move, reason: say(s.reason) });
  $('sugestaoTexto').textContent = t('ui.suggestion', { label: tagName(s.tag), text: resumo });
  const botao = $<HTMLButtonElement>('btnAceitarSugestao');
  botao.hidden = aplicada;
  if (aplicada) $('sugestaoTexto').textContent += t('ui.suggestion.applied');
}

function drawNotes(d: GameDetail, resumo: FullSummary | null): void {
  const eu = resumo?.me ? (resumo.me === 'white' ? resumo.white : resumo.black) : undefined;
  const critico = eu?.criticalMoves[0];
  currentSuggestion = critico?.mistakeType
    ? { tag: critico.mistakeType.tag, move: `${critico.number}${critico.san}`, reason: critico.mistakeType.reason }
    : undefined;
  updateSuggestion();
  const a: Annotation = d.annotation ?? { tags: [], notes: '' };
  drawChips(a);
  $<HTMLTextAreaElement>('txtNotas').value = a.notes;
  $<HTMLInputElement>('tttLink').value = a.ttt?.link ?? '';
  $<HTMLTextAreaElement>('tttTexto').value = a.ttt?.text ?? '';
  notesNotice('');
}

function bindNotes(): void {
  $('txtNotas').addEventListener('change', () => void saveAnnotation({ notes: $<HTMLTextAreaElement>('txtNotas').value }));
  const salvarTtt = () =>
    void saveAnnotation({ ttt: { link: $<HTMLInputElement>('tttLink').value.trim(), text: $<HTMLTextAreaElement>('tttTexto').value } });
  $('tttLink').addEventListener('change', salvarTtt);
  $('tttTexto').addEventListener('change', salvarTtt);
}

/* ---------- background analysis ---------- */

const idsToDeepen = (): string[] => allGames.filter((p) => !p.analyzed && p.evals > 0).map((p) => p.id);

/**
 * "Deepen": shows the choices screen (pace, period, minimum moves) and only then asks for the confirmation with the
 * time.
 */
async function deepenWithChoice(): Promise<void> {
  const alvo = allGames.filter((p) => !p.analyzed && p.evals > 0);
  if (alvo.length === 0) return;
  const registros = alvo.map((p) => ({ timeControl: p.timeControl?.trim() || NO_PACE, plyCount: p.plies, month: monthOfDate(p.date), exists: false, clock: false }));
  const filter = await pickInPreview({ records: registros, minMoves: 0 }, duration, 'aprofundar');
  if (!filter) return;
  askAnalysis(alvo.filter((_, i) => passes(registros[i]!, filter)).map((p) => p.id), t('ui.analysis.deepen_explain'));
}

/** Asks for confirmation (with the estimated time) and puts the games in the background analysis queue. */
export function askAnalysis(ids: string[], explicacao: string): void {
  if (ids.length === 0) return;
  const eta = duration(ids.reduce((s, id) => s + positionsOf(id), 0));
  const prof = config ? t('ui.analysis.depth', { n: config.depth }) : t('ui.analysis.depth_from_settings');
  const tempo = eta ? t('ui.analysis.eta', { eta }) : t('ui.analysis.eta_unknown', { depth: prof });
  const ok = window.confirm(t('ui.analysis.confirm', { explain: explicacao, games: t('ui.games.count', { count: ids.length }), time: tempo }));
  if (!ok) return;
  ids.forEach((id) => toAnalyze.add(id));
  void window.api.analysis.iniciar(ids).then(onQueueChange);
}

/**
 * Sends the N most recent games not yet analyzed to analysis (of any result, or only the losses, with a warning that
 * the sample becomes biased). Returns how many got in; 0 = nothing to analyze.
 */
export function analyzeRecent(quantas: number, soDerrotas: boolean, semAvaliacao = false): number {
  const ids = pickRecent(allGames, quantas, soDerrotas, myResult, semAvaliacao);
  if (ids.length === 0) return 0;
  let explicacao = t('ui.analysis.recent_explain', { games: t('ui.games.count', { count: ids.length }) });
  if (soDerrotas) explicacao += `\n\n${t('ui.analysis.losses_only_warning')}`;
  askAnalysis(ids, explicacao);
  return ids.length;
}

/** From the BASE list: deepens only the games of that finding that still have only the PGN's evaluation. */
export function deepenFinding(ids: string[]): number {
  const alvo = ids.filter((id) => findGame((p) => p.id === id)?.analyzed === false || findGame((p) => p.id === id)?.analyzed === undefined);
  askAnalysis(alvo, t('ui.analysis.deepen_explain'));
  return alvo.length;
}

function updateAnalysisButtons(): void {
  const ativa = Boolean(queue?.active);
  const semAvaliacao = allGames.filter((p) => !p.analyzed && p.evals === 0);
  const todasBtn = $<HTMLButtonElement>('btnAnalisarTodas');
  todasBtn.hidden = ativa || semAvaliacao.length === 0;
  todasBtn.textContent = t('ui.games.analyze_missing.count', { n: semAvaliacao.length });
  const aprofundaveis = idsToDeepen();
  const aprofundarBtn = $<HTMLButtonElement>('btnAprofundar');
  aprofundarBtn.hidden = ativa || aprofundaveis.length === 0;
  aprofundarBtn.textContent = t('ui.games.deepen.count', { n: aprofundaveis.length });

  const faixa = $('faixaAnalise');
  faixa.hidden = !ativa;
  if (queue?.current) {
    const ativas = queue.activeOnes;
    // the bar shows the whole round (finished games + the fraction of each one in progress), not just one game
    const feitas = queue.completed + queue.failures.length;
    const todasDaRodada = feitas + ativas.length + queue.queued;
    const andamento = ativas.reduce((s, a) => s + (a.total ? a.done / a.total : 0), 0);
    $<HTMLProgressElement>('progAnalise').value = Math.round(((feitas + andamento) / todasDaRodada) * 100);
    // positions still missing: the rest of each game in progress + all those still waiting
    const emAndamento = new Set(ativas.map((a) => a.id));
    const faltam =
      ativas.reduce((s, a) => s + Math.max(0, a.total - a.done), 0) +
      [...toAnalyze].filter((id) => !emAndamento.has(id)).reduce((s, id) => s + positionsOf(id), 0);
    const eta = duration(faltam, ativas.length);
    const restante = eta ? t('ui.analysis.remaining', { eta }) : '';
    if (ativas.length > 1) {
      $('textoAnalise').textContent = t('ui.analysis.progress_parallel', { k: ativas.length, done: feitas, all: todasDaRodada, eta: restante });
    } else {
      const nome = findGame((p) => p.id === queue!.current!.id);
      $('textoAnalise').textContent = t('ui.analysis.progress', {
        n: feitas + 1,
        all: todasDaRodada,
        name: nome ? `${nome.white} – ${nome.black}` : t('ui.analysis.game_fallback'),
        eta: restante,
      });
    }
  }

  const btn = $<HTMLButtonElement>('btnAnalisar');
  const emAnalise = Boolean(queue?.activeOnes.some((a) => a.id === selected));
  const feita = findGame((p) => p.id === selected)?.analyzed;
  btn.disabled = emAnalise;
  btn.textContent = emAnalise ? t('ui.analysis.analyzing') : feita ? t('ui.games.reanalyze') : t('ui.games.analyze_this');
}

function onQueueChange(estado: QueueState): void {
  const eraAtiva = queue?.active;
  queue = estado;
  measureTime(estado);
  if (!estado.active) toAnalyze = new Set();
  updateAnalysisButtons();
  if (eraAtiva && !estado.active) {
    rememberTime();
    const falha = estado.failures[0];
    if (falha) notice(t('ui.analysis.failed', { games: t('ui.games.count', { count: estado.failures.length }), reason: translateText(falha.error) }), true);
    else if (estado.completed > 0) notice(t('ui.analysis.done', { count: estado.completed }));
  }
}

async function onAnalysisDone(id: string): Promise<void> {
  toAnalyze.delete(id);
  await refreshGames();
  if (id === selected) await open(id, ply); // reopens at the same move, now with the app's analysis
}

/** Import files or a folder: large files go through the preview, where the user chooses what gets in. */
async function importWithPreview(origem: 'arquivos' | 'pasta'): Promise<void> {
  const resposta = await window.api.prepareImport(origem);
  if (!resposta) return; // the user canceled the picker
  if ('result' in resposta) return afterImport(resposta.result);
  const filter = await pickInPreview(resposta.preview, duration, 'importar', studyMode);
  if (!filter) return void (await window.api.cancelarImportacao());
  await afterImport(await window.api.confirmarImportacao(filter, $<HTMLInputElement>('previaEstudo').checked));
}

async function afterImport(r: ImportResult | null): Promise<void> {
  if (!r) return; // the user canceled the picker
  showImport(r);
  await refreshGames();
}

/* ---------- summary (general comment) ---------- */

type Aba = 'lances' | 'resumo' | 'criticos' | 'notas' | 'ficha';
/** the tab the user chose by hand; until they choose, analyzed games open on the Summary */
let chosenTab: Aba | undefined;

function showTab(aba: Aba): void {
  if (blind && (aba === 'resumo' || aba === 'criticos')) aba = 'lances'; // those tabs are the engine's reading
  $('lances').hidden = aba !== 'lances';
  $('resumoPartida').hidden = aba !== 'resumo';
  $('criticosPartida').hidden = aba !== 'criticos';
  $('notasPartida').hidden = aba !== 'notas';
  $('fichaPartida').hidden = aba !== 'ficha';
  $('abaLances').classList.toggle('ativa', aba === 'lances');
  $('abaResumo').classList.toggle('ativa', aba === 'resumo');
  $('abaCriticos').classList.toggle('ativa', aba === 'criticos');
  $('abaNotas').classList.toggle('ativa', aba === 'notas');
  $('abaFicha').classList.toggle('ativa', aba === 'ficha');
}

const pawnsTxt = (cp: number) => decimal(Math.abs(cp) / 100, 1);

function summaryTable(cabecalho: string[], linhas: string[][], numericas = true): HTMLTableElement {
  const t = document.createElement('table');
  const cab = t.createTHead().insertRow();
  cabecalho.forEach((c, i) => {
    const th = document.createElement('th');
    th.textContent = c;
    if (numericas && i > 0) th.className = 'n';
    cab.append(th);
  });
  const corpo = t.createTBody();
  for (const l of linhas) {
    const tr = corpo.insertRow();
    l.forEach((c, i) => {
      const td = tr.insertCell();
      td.textContent = c;
      if (numericas && i > 0) td.className = 'n';
    });
  }
  return t;
}

/** Smallest loss (in centipawns) worth listing as a "costliest move" in a game with no clear mistake. */
const COSTLY_MIN = 40;

function eventButton(c: CriticalMove, classe: string, rotulo: string, detalheTxt: string): HTMLButtonElement {
  const b = makeElement('button', `evento ${classe}`);
  b.type = 'button';
  const forte = makeElement('b', undefined, `${c.number}${showMoves(c.san)}`);
  b.append(forte, document.createTextNode(` ${rotulo}`));
  b.append(makeElement('small', undefined, detalheTxt));
  // the symbol of the move in the corner, colored by how serious it was (??, ?, ?!, or # for a missed mate)
  const nag = classe === 'mate' ? 'mate' : classify(c.loss);
  const simbolo = nag === 'mate' ? '#' : nag === 4 ? '??' : nag === 2 ? '?' : nag === 6 ? '?!' : '';
  if (simbolo) {
    b.classList.add(`sev-${nag}`);
    b.append(makeElement('span', 'selo', simbolo));
  }
  b.addEventListener('click', () => goTo(c.ply));
  return b;
}

function drawSummary(r: FullSummary | null): void {
  const el = $('resumoPartida');
  el.replaceChildren();
  if (!r) {
    el.append(makeElement('p', 'hint', t('ui.summary.no_eval')));
    // nothing from the previous game may stay in the critical moments (tab and zen box)
    $('criticosPartida').replaceChildren();
    for (const id of ['topoCriticos', 'topoMates', 'topoChances']) $(id).replaceChildren();
    syncTopTabs();
    $('abaCriticos').hidden = true;
    return;
  }
  if (r.source === 'pgn') el.append(makeElement('p', 'aviso-fonte', t('ui.summary.basic')));

  const geral = makeElement('div', 'geral');
  for (const paragrafo of r.text) geral.append(makeElement('p', undefined, paragrafo.map(say).join(' ')));
  el.append(geral);

  const nome = (l: SideSummary) => (r.me === l.side ? `${l.name}${t('ui.summary.you_suffix')}` : l.name);
  const quem = (l: SideSummary) => (r.me === l.side ? t('ui.summary.you_lc') : l.name);
  const b = r.white;
  const p = r.black;
  const tempo = (l: SideSummary) => (l.avgTimeMs === null ? '–' : `${decimal(l.avgTimeMs / 1000, 1)} s`);
  // one card per side: the two big numbers first, the counts below (the same numbers the table had)
  const cartao = (l: SideSummary, cor: 'white' | 'black'): HTMLElement => {
    const c = makeElement('div', r.me === l.side ? 'lado eu' : 'lado');
    c.append(makeElement('div', 'lado-nome', nome(l)), makeElement('div', 'lado-cor', t(cor === 'white' ? 'ui.play.white' : 'ui.play.black')));
    c.append(makeElement('div', 'grande', l.avgLoss === null ? '–' : `${l.avgLoss} cp`), makeElement('div', 'rotulo', t('ui.summary.avg_loss')));
    c.append(makeElement('div', 'grande', l.accuracy === null ? '–' : `${decimal(l.accuracy)}%`), makeElement('div', 'rotulo', t('ui.summary.accuracy')));
    const mini = makeElement('div', 'mini');
    const linha = (rotulo: string, valor: string, classe = ''): void => {
      const d = makeElement('div', `mini-linha ${classe}`.trim());
      d.append(makeElement('span', undefined, rotulo), makeElement('b', undefined, valor));
      mini.append(d);
    };
    if (r.topNDisponivel) linha(r.topN === 1 ? t('ui.summary.topn_best') : t('ui.summary.topn_n', { n: r.topN }), `${l.topN.hits}/${l.topN.total}`);
    linha(t('ui.summary.inaccuracies'), String(l.inaccuracies), 'q-6');
    linha(t('ui.summary.mistakes'), String(l.errors), 'q-2');
    linha(t('ui.summary.blunders'), String(l.blunders), 'q-4');
    if (l.avgTimeMs !== null) linha(t('ui.summary.avg_time'), tempo(l));
    c.append(mini);
    return c;
  };
  el.append(makeElement('h4', undefined, t('ui.summary.both_sides')));
  const lados = makeElement('div', 'lados');
  lados.append(cartao(b, 'white'), cartao(p, 'black'));
  el.append(lados);

  el.append(makeElement('h4', undefined, t('ui.summary.by_phase')));
  el.append(
    summaryTable(
      [t('ui.summary.phase'), t('ui.play.white'), t('ui.play.black')],
      b.phases.map((f, i) => [
        f.name,
        f.avgLoss === null ? '–' : `${f.avgLoss} cp`,
        p.phases[i]?.avgLoss === null || p.phases[i]?.avgLoss === undefined ? '–' : `${p.phases[i]!.avgLoss} cp`,
      ]),
    ),
  );

  // critical moments and missed mates: your side first. They are drawn twice: in the summary and in a box that zen mode shows
  // beside the questions.
  const appendCriticals = (alvo: HTMLElement, matesBox: HTMLElement = alvo, chancesBox: HTMLElement = alvo): void => {
    const ordem = r.me === 'black' ? [p, b] : [b, p];
    const criticos = ordem.flatMap((l) => l.criticalMoves.map((c) => ({ l, c })));
    if (criticos.length) {
      alvo.append(makeElement('h4', undefined, t('ui.summary.critical')));
      for (const { l, c } of criticos) {
        const partes = [say(stateArrow(moverEvaluation(c.evalBefore, l.side), moverEvaluation(c.evalAfter, l.side)))];
        if (c.best) partes.push(t('ui.summary.best_was', { best: c.best }));
        if (c.spentMs !== undefined) partes.push(t('ui.summary.spent', { s: Math.round(c.spentMs / 1000) }));
        alvo.append(eventButton(c, c.loss >= 300 ? 'grave' : '', t('ui.summary.lost_pawns', { who: quem(l), amount: howMuchWorse(Math.abs(c.loss)) }), partes.join(' · ')));
      }
    }
    const mates = ordem.flatMap((l) => l.missedMates.map((m) => ({ l, m })));
    if (mates.length) {
      matesBox.append(makeElement('h4', undefined, t('ui.summary.missed_mates')));
      for (const { l, m } of mates) {
        const c: CriticalMove = { ply: m.ply, number: m.number, san: m.san, loss: 0 };
        matesBox.append(eventButton(c, 'mate', t('ui.summary.mate_was_there', { who: quem(l), n: m.mateIn }), m.best ? t('ui.summary.the_move_was', { best: m.best }) : ''));
      }
    }
    // what the opponent gave and I did not take (only on my side: it is my chance that went by)
    const eu = r.me === 'black' ? p : r.me === 'white' ? b : undefined;
    if (eu && eu.wastedChances.length) {
      chancesBox.append(makeElement('h4', undefined, t('ui.summary.wasted_title', { wasted: eu.wastedChances.length, given: eu.chancesGiven })));
      for (const w of eu.wastedChances) {
        const c: CriticalMove = { ply: w.ply, number: w.number, san: w.san, loss: 0 };
        const partes = [say(stateArrow(moverEvaluation(w.evalBefore, eu.side), moverEvaluation(w.evalAfter, eu.side)))];
        if (w.best) partes.push(t('ui.summary.best_was', { best: w.best }));
        chancesBox.append(eventButton(c, '', t('ui.summary.wasted', { given: w.given }), partes.join(' · ')));
      }
    }
    // a clean game still has a story: its costliest moves, even when none was a clear mistake
    if (!criticos.length && !mates.length && detail) {
      const custosos = detail.moves.filter((m) => (m.loss ?? 0) >= COSTLY_MIN && m.evalBefore && m.evaluation).sort((x, y) => y.loss! - x.loss!).slice(0, 3);
      if (custosos.length) {
        alvo.append(makeElement('h4', undefined, t('ui.summary.costliest')));
        for (const m of custosos) {
          const c: CriticalMove = { ply: m.ply, number: m.side === 'white' ? `${m.number}.` : `${m.number}...`, san: m.san, loss: m.loss! };
          const lado = m.side === 'white' ? b : p;
          const partes = [say(stateArrow(moverEvaluation(m.evalBefore!, m.side), moverEvaluation(m.evaluation!, m.side)))];
          if (m.best) partes.push(t('ui.summary.best_was', { best: m.best }));
          alvo.append(eventButton(c, '', t('ui.summary.lost_pawns', { who: quem(lado), amount: howMuchWorse(m.loss!) }), partes.join(' · ')));
        }
      }
    }
  };
  // outside zen mode the critical moments have their own tab (shown only when there is something to show)
  const painelCriticos = $('criticosPartida');
  painelCriticos.replaceChildren();
  appendCriticals(painelCriticos);
  $('abaCriticos').hidden = painelCriticos.childElementCount === 0;
  for (const id of ['topoCriticos', 'topoMates', 'topoChances']) $(id).replaceChildren();
  appendCriticals($('topoCriticos'), $('topoMates'), $('topoChances'));
  syncTopTabs();
}

/* ---------- partida aberta ---------- */

/** Opens a library game on the Games screen (used after playing). */
export async function openGame(id: string, lance = 0): Promise<void> {
  await refreshGames();
  await open(id, lance);
}

async function open(id: string, lance = 0): Promise<void> {
  const mesma = id === selected;
  selected = id;
  drawList();
  try {
    detail = await window.api.detail(id);
  } catch (e) {
    detail = undefined;
    notice(e instanceof Error ? message(e) : t('ui.error.open_game'), true);
    $('areaPartida').hidden = true;
    refreshZen();
    $('painelPartida').hidden = true;
    $('painelVazio').hidden = false;
    void refreshToday();
    return;
  }
  const resumo = findGame((p) => p.id === id);
  $('areaPartida').hidden = false;
  refreshZen();
  $('painelVazio').hidden = true;
  $('painelPartida').hidden = false;
  $('aviso').hidden = true;

  if (!mesma) orientation = orientationFor(resumo);
  fillPlayers(detail, resumo);
  fillInfo(detail, resumo);
  drawMoves(detail);
  drawChart(detail);
  updateDeepRow();
  const resumoDaPartida = summarizeGame(detail, { white: resumo?.white ?? t('ui.play.white'), black: resumo?.black ?? t('ui.play.black') }, config?.myNames ?? []);
  drawSummary(resumoDaPartida);
  drawNotes(detail, resumoDaPartida);
  // every game with some evaluation (the app's or the PGN's) opens on the Summary, until the user chooses another tab
  const wanted = chosenTab === 'criticos' && ($('abaCriticos').hidden || zen) ? undefined : chosenTab;
  showTab(wanted ?? (resumoDaPartida ? 'resumo' : 'lances'));
  updateAnalysisButtons();
  goTo(lance);
}

function sourceText(d: GameDetail): string {
  if (d.evaluationSource === 'analise' && d.analysis) {
    const linhas = t('ui.source.lines', { count: d.analysis.multipv });
    return t('ui.source.analysis', { engine: d.analysis.engine, limit: d.analysis.limit, lines: linhas });
  }
  if (d.evaluationSource === 'pgn') return t('ui.source.pgn');
  return t('ui.source.none');
}

function tag(d: GameDetail, nome: string): string | undefined {
  const v = d.headers[nome];
  return v && v !== '?' ? v : undefined;
}

function accuracy(valor?: string): string {
  const n = valor ? Number(valor) : NaN;
  return Number.isFinite(n) ? t('ui.accuracy', { v: n }) : '';
}

/** Adds this player's name to "my names" in Settings and redraws everything that depends on who I am. */
async function definirQuemSou(nome: string): Promise<void> {
  const current = config?.myNames ?? [];
  config = await window.api.config.save({ myNames: [...current, nome] });
  await reloadAll();
}

function fillPlayers(d: GameDetail, r?: GameSummary): void {
  const linha = (id: string, branca: boolean) => {
    const el = $(id);
    el.querySelector<HTMLElement>('.peca')!.className = `peca ${branca ? 'b' : 'p'}`;
    el.querySelector<HTMLElement>('.nome')!.textContent = (branca ? r?.white : r?.black) ?? (branca ? t('ui.play.white') : t('ui.play.black'));
    el.querySelector<HTMLElement>('.elo')!.textContent = tag(d, branca ? 'WhiteElo' : 'BlackElo') ?? '';
    el.querySelector<HTMLElement>('.prec')!.textContent = accuracy(tag(d, branca ? 'WhiteAccuracy' : 'BlackAccuracy'));
    // who am I: the app analyzes MY moves; when neither name is in Settings, one click teaches it
    el.querySelector('.eu')?.remove();
    const nome = (branca ? r?.white : r?.black) ?? '';
    const outro = (branca ? r?.black : r?.white) ?? '';
    if (!nome) return;
    let marca: HTMLElement | undefined;
    if (isMe(nome) && !isMe(outro)) marca = makeElement('span', 'eu', t('ui.games.me'));
    else if (!isMe(nome) && !isMe(outro) && !(looksLikeEngine(nome) && looksLikeEngine(outro))) {
      const b = makeElement('button', 'eu eu-botao', t('ui.games.this_is_me'));
      b.type = 'button';
      b.title = t('ui.games.this_is_me.tip');
      b.addEventListener('click', () => void definirQuemSou(nome));
      marca = b;
    }
    if (marca) el.querySelector<HTMLElement>('.nome')!.after(marca);
  };
  const baixoBranco = orientation === 'white';
  linha('jogadorBase', baixoBranco);
  linha('jogadorTopo', !baixoBranco);
}

/**
 * Values the program itself writes in the PGN (in standard English) appear in the screen's language; the rest stays
 * as it came.
 */
const OWN_TERMINATIONS: Record<string, TextKey> = {
  checkmate: 'ui.play.end.checkmate',
  stalemate: 'ui.play.end.stalemate',
  'insufficient material': 'ui.play.end.insufficient',
  'threefold repetition': 'ui.play.end.repetition',
  'fifty-move rule': 'ui.play.end.fifty',
  'time forfeit': 'ui.play.end.time',
  resignation: 'ui.play.end.resignation',
};

function knownValue(campo: 'Event' | 'Termination', valor: string | undefined): string | undefined {
  if (!valor) return valor;
  if (campo === 'Event') {
    if (valor === 'Game against an engine') return t('ui.info.engine_game');
    if (valor === 'Game against an engine (from a position)') return t('ui.info.engine_game_from');
    return valor;
  }
  const chave = OWN_TERMINATIONS[valor.trim().toLowerCase()];
  return chave ? t(chave) : valor;
}

/** The FEN of a pasted text that is only a position (no moves), or undefined when it is anything else. */
function pastedPosition(text: string): string | undefined {
  const limpo = cleanPastedPgn(text);
  if (!limpo) return undefined;
  const fen = /^\[FEN "([^"]+)"\]$/m.exec(limpo.pgn)?.[1];
  return fen && /\n\n\s*(\*|1-0|0-1|1\/2-1\/2)\s*$/.test(limpo.pgn) ? fen : undefined;
}

/* ---------- edit and delete a game ---------- */

const EDIT_FIELDS: [string, string][] = [['White', 'edBrancas'], ['Black', 'edPretas'], ['Event', 'edEvento'], ['Date', 'edData'], ['Result', 'edResultado']];

function showEdit(editing: boolean): void {
  $('editarPartida').hidden = !editing;
  $('acoesPartida').hidden = editing;
}

function startEdit(): void {
  if (!detail) return;
  for (const [campo, id] of EDIT_FIELDS) $<HTMLInputElement | HTMLSelectElement>(id).value = tag(detail, campo) ?? (campo === 'Result' ? '*' : '');
  showEdit(true);
}

async function saveEdit(): Promise<void> {
  if (!selected) return;
  const edits: Record<string, string> = {};
  for (const [campo, id] of EDIT_FIELDS) edits[campo] = $<HTMLInputElement | HTMLSelectElement>(id).value;
  try {
    const novo = await window.api.editGame(selected, edits);
    showEdit(false);
    await refreshGames();
    await open(novo, ply);
    notice(t('ui.edit.saved'));
  } catch (e) {
    notice(e instanceof Error ? message(e) : t('ui.error.unknown'), true);
  }
}

async function exportSelected(): Promise<void> {
  if (!selected) return;
  await saveThought();
  try {
    const arquivo = await window.api.exportGame(selected);
    if (arquivo) notice(t('ui.share.done', { file: arquivo }));
  } catch (e) {
    notice(e instanceof Error ? message(e) : t('ui.error.unknown'), true);
  }
}

/** Sends the open game to the Studies, or brings it back; either way it leaves the list on screen. */
async function moveSelected(): Promise<void> {
  if (!selected) return;
  const toStudies = !allStudies.some((p) => p.id === selected);
  await saveThought();
  try {
    await window.api.setStudy(selected, toStudies);
  } catch (e) {
    notice(e instanceof Error ? message(e) : t('ui.error.unknown'), true);
    return;
  }
  closeGame();
  void refreshToday();
  await refreshGames();
  notice(t(toStudies ? 'ui.study.sent' : 'ui.study.returned'));
}

/** The program's words about one move: the PGN's own comment, or what the analysis says (as the comment box shows it). */
const moveWords = (l: MoveDetail): string | undefined =>
  l.comment ?? (isRivalMove(l) ? rivalComment(l) : l.appComment?.map((m) => say(speak(m, l.side))).join(' '));

/**
 * The open game on pages to save as PDF: the position with its arrows and, after it, everything the screen has in its tabs
 * (questions already answered, critical moments, the words on each move, summary, notes, moves and details).
 */
function gamePdf(): void {
  if (!selected || !detail || !board || blind) return;
  const d = detail;
  // a copy of what is on screen, without ids (they stay with the originals) and without the "?" helps
  const copy = (id: string): HTMLElement | undefined => {
    const original = $(id);
    if (!original.textContent?.trim() && !original.querySelector('svg')) return undefined;
    const clone = original.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    clone.hidden = false;
    for (const e of clone.querySelectorAll('[id]')) e.removeAttribute('id');
    for (const e of clone.querySelectorAll('.gloss')) e.remove();
    return clone;
  };
  const section = (title: string, ...content: (HTMLElement | undefined)[]): HTMLElement | undefined => {
    const inside = content.filter((x): x is HTMLElement => Boolean(x));
    if (inside.length === 0) return undefined;
    const sec = makeElement('section', 'rel-secao');
    sec.append(makeElement('h2', undefined, title), ...inside);
    return sec;
  };
  // on screen the list of critical moments says "click to see on the board": there is nothing to click on paper
  const withoutHeading = (block: HTMLElement | undefined): HTMLElement | undefined => {
    block?.querySelector('h3, h4')?.remove();
    return block;
  };
  const moveName = (l: MoveDetail): string => `${l.number}${l.side === 'white' ? '.' : '...'} ${showMoves(l.san)}`;
  const player = (id: string): string => ['.nome', '.elo'].map((c) => $(id).querySelector(c)?.textContent ?? '').join(' ').trim();
  const move = d.moves[ply - 1];
  const value = $('valorAval').textContent ?? '';
  const boardBox = makeElement('div', 'rel-tab rel-tab-grande');
  const state = board.state;
  const fen = board.getFen();

  const side = move?.side ?? 'white';
  const questions = ply > 0 ? questionsForMove(d, ply).filter((q) => q.id === 'resign' || !(move && isRivalMove(move))) : [];
  const answered = questions.map((q) => {
    const item = makeElement('div', 'rel-achado');
    item.append(makeElement('h3', undefined, say(speak(q.question, side))), makeElement('p', undefined, q.answer.map((m) => say(speak(m, side))).join(' ')));
    if (q.id === 'resign' && move) for (const text of resignLineText(move.fen)) item.append(makeElement('p', undefined, text));
    return item;
  });

  const words = d.moves.flatMap((l) => {
    const text = moveWords(l);
    const mine = d.annotation?.comments?.[String(l.ply)];
    if (!text && !mine) return [];
    const p = makeElement('p', 'rel-fala');
    p.append(makeElement('b', undefined, `${moveName(l)} `), document.createTextNode([text, mine ? `${t('ui.moves.your_comment')} ${mine}` : ''].filter(Boolean).join(' ')));
    return [p];
  });

  const written = (label: string, id: string): HTMLElement | undefined => {
    const text = $<HTMLTextAreaElement>(id).value.trim();
    if (!text) return undefined;
    const box = makeElement('div');
    box.append(makeElement('h3', undefined, label), makeElement('p', 'rel-escrito', text));
    return box;
  };
  const labels = d.annotation?.tags?.length ? makeElement('p', undefined, `${t('ui.games.labels')}: ${[...$('chipsEtiquetas').querySelectorAll('.ativa')].map((e) => e.textContent).join(', ')}`) : undefined;

  const parts = [
    makeElement('h1', undefined, `${player('jogadorBase')} – ${player('jogadorTopo')}`),
    makeElement('p', 'rel-meta', [move ? moveName(move) : '', value].filter(Boolean).join(' · ')),
    boardBox,
    copy('legendaSetas'),
    copy('comentarioLance'),
    copy('graficoAval'),
    copy('fonteAval'),
    section(t('ask.title'), ...answered),
    section(t('ui.games.tab.summary'), copy('resumoPartida')),
    section(t('ui.games.tab.critical'), withoutHeading(copy('criticosPartida'))),
    section(t('ui.games.tab.notes'), labels, written(t('ui.games.my_notes'), 'txtNotas'), written('Take Take Take', 'tttTexto')),
    section(t('ui.games.pdf.words'), ...words),
    section(t('ui.games.tab.moves'), copy('lances')),
    section(t('ui.games.tab.info'), copy('infoPartida')),
    makeElement('p', 'rel-rodape', t('ui.report.footer')),
  ].filter((x): x is HTMLElement => Boolean(x));
  openGamePage(parts, () => {
    Chessground(boardBox, {
      fen,
      orientation: state.orientation,
      viewOnly: true,
      coordinates: true,
      animation: { enabled: false },
      highlight: { lastMove: true, check: false },
      lastMove: state.lastMove,
      drawable: { autoShapes: [...state.drawable.autoShapes, ...state.drawable.shapes] },
    });
  });
}

async function deleteSelected(): Promise<void> {
  if (!selected || !window.confirm(t('ui.delete.confirm'))) return;
  try {
    await window.api.deleteGame(selected);
  } catch (e) {
    notice(e instanceof Error ? message(e) : t('ui.error.unknown'), true);
    return;
  }
  selected = undefined;
  detail = undefined;
  $('areaPartida').hidden = true;
  $('painelPartida').hidden = true;
  $('painelVazio').hidden = false;
    void refreshToday();
  refreshZen();
  await refreshGames();
  notice(t('ui.delete.done'));
}

function fillInfo(d: GameDetail, r?: GameSummary): void {
  showEdit(false);
  const study = allStudies.some((p) => p.id === selected);
  $('btnEstudo').dataset['i18n'] = study ? 'ui.study.back' : 'ui.study.send';
  $('btnEstudo').textContent = t(study ? 'ui.study.back' : 'ui.study.send');
  // what the game file says; files without it (Chess.com, typed games) get the name read from the moves
  const read = openingAt(d.moves, d.moves.length);
  const opening = [tag(d, 'ECO'), tag(d, 'Opening')].filter(Boolean).join(' · ');
  const openingText = tag(d, 'Opening') || !read ? opening : `${read.eco} · ${read.name}`;
  const campos: [string, string | undefined][] = [
    [t('ui.info.event'), knownValue('Event', tag(d, 'Event'))],
    [t('ui.info.date'), r ? formatDate(r.date) : tag(d, 'Date')],
    [t('ui.info.result'), tag(d, 'Result')],
    [t('ui.info.opening'), openingText || undefined],
    [t('ui.info.termination'), knownValue('Termination', tag(d, 'Termination'))],
    [t('ui.info.source'), r ? originName(r.origin) : undefined],
    [t('ui.info.annotator'), tag(d, 'Annotator')],
  ];
  const dl = $('infoPartida');
  dl.replaceChildren();
  for (const [k, v] of campos) {
    if (!v) continue;
    dl.append(makeElement('dt', undefined, k), makeElement('dd', undefined, v));
  }
}

/**
 * The position after a move in the program's own words ("winning", "a bit worse"…), from the point of view of the side at the
 * bottom of the board. Nothing is shown when the game has no evaluation.
 */
function stateWord(ev: Evaluation | undefined): HTMLElement {
  const vistaBrancas = orientation === 'white';
  if (!ev) return makeElement('span', 'palavra');
  if (ev.end === 'mate') {
    const bom = (ev.mate !== undefined && ev.mate > 0) === vistaBrancas;
    return makeElement('span', `palavra ${bom ? 'bom' : 'ruim'}`, t('eval.checkmate'));
  }
  const a = evaluationForSide(ev, vistaBrancas);
  if (a.mate !== undefined) {
    return makeElement('span', `palavra ${a.mate > 0 ? 'bom' : 'ruim'}`, t(a.mate > 0 ? 'ui.moves.mate_for' : 'ui.moves.mate_against', { n: Math.abs(a.mate) }));
  }
  const estado = positionState(a);
  const cp = a.cp ?? 0;
  return makeElement('span', `palavra ${cp >= 30 ? 'bom' : cp <= -30 ? 'ruim' : 'igual'}`, say(estado));
}

function drawMoves(d: GameDetail): void {
  const box = $('lances');
  box.replaceChildren();
  if (d.moves.some((l) => l.evaluation)) {
    box.append(makeElement('p', 'legenda-lances', t(orientation === 'white' ? 'ui.moves.words_white' : 'ui.moves.words_black')));
  }
  // a variation hangs on the move it replaces; its block goes after the row is complete (after Black's move), so the grid
  // of White | Black is not broken in the middle
  let pendentes: MoveDetail[] = [];
  const flushVariations = () => {
    for (const m of pendentes) box.append(variationBlock(m));
    pendentes = [];
  };
  // in a study the author's words are what there is to read: the list shows where they are
  const study = allStudies.some((p) => p.id === selected);
  d.moves.forEach((l, i) => {
    // each row: move number | White | its words | Black | its words. If the starting position is Black's, White's cells stay empty
    if (l.side === 'white') box.append(makeElement('span', 'num', `${l.number}.`));
    else if (i === 0) box.append(makeElement('span', 'num', `${l.number}.`), makeElement('span'), makeElement('span'));
    const b = makeElement('button', undefined, showMoves(l.san));
    b.type = 'button';
    b.dataset['ply'] = String(l.ply);
    const nag = l.nags.find((n) => NAG_SYMBOL[n]);
    if (nag) b.append(makeElement('span', `q q-${nag}`, NAG_SYMBOL[nag]));
    if (l.comment?.includes('★')) b.append(makeElement('span', 'estrela', '★'));
    if (study && l.comment) b.append(makeElement('span', 'fala', '💬'));
    // marking color coming from ChessLog/Take Take Take: a stripe on the side of the move
    const marca = d.annotation?.marks?.[String(l.ply)];
    if (marca && /^#[0-9a-f]{3,8}$/i.test(marca)) b.style.boxShadow = `inset 4px 0 0 ${marca}`;
    if (d.annotation?.comments?.[String(l.ply)]) b.title = t('ui.moves.has_comment');
    b.addEventListener('click', () => goTo(l.ply));
    const word = stateWord(l.evaluation);
    word.title = word.textContent ?? ''; // in a narrow panel the word may be cut: the whole of it is in the tooltip
    box.append(b, word);
    if (l.variations?.length) pendentes.push(l);
    if (l.side === 'black' || i === d.moves.length - 1) flushVariations();
  });
}

/** The lines the author wrote as alternatives to a move, each one clickable move by move. */
function variationBlock(m: MoveDetail): HTMLElement {
  const bloco = makeElement('div', 'variantes');
  const voltar = () => goTo(m.ply - 1);
  for (const v of m.variations ?? []) bloco.append(variationLine(v, voltar));
  return bloco;
}

function variationLine(v: Variation, back: () => void): HTMLElement {
  const linha = makeElement('div', 'variante');
  v.moves.forEach((vm, i) => {
    if (vm.side === 'white') linha.append(makeElement('span', 'vnum', `${vm.number}.`));
    else if (i === 0) linha.append(makeElement('span', 'vnum', `${vm.number}…`));
    const b = makeElement('button', 'vlance', showMoves(vm.san));
    b.type = 'button';
    const nag = vm.nags.find((n) => NAG_SYMBOL[n]);
    if (nag) b.append(makeElement('span', `q q-${nag}`, NAG_SYMBOL[nag]));
    if (vm.comment) b.title = vm.comment;
    varButtons.set(vm, b);
    b.addEventListener('click', () => openLine(v.moves, i, back));
    linha.append(b);
    // an alternative to this very move: in parentheses, after it
    for (const filha of vm.variations ?? []) {
      const aqui = () => (i > 0 ? openLine(v.moves, i - 1, back) : back());
      const sub = variationLine(filha, aqui);
      sub.classList.add('aninhada');
      linha.append(sub);
    }
  });
  return linha;
}

/** Shows on the board the position after a move of a variation (it never touches the game's main line). */
function openLine(line: VariationMove[], index: number, back: () => void): void {
  const m = line[index];
  if (!detail || !m) return;
  if (!board) goTo(ply); // the board is created by goTo
  if (!board) return;
  if (mine) {
    void keepMine();
    endMine();
  }
  varState = { line, index, back };
  lockBoard();
  board.set({
    fen: m.fen,
    orientation,
    turnColor: m.fen.split(' ')[1] === 'b' ? 'black' : 'white',
    check: /[+#]/.test(m.san),
    lastMove: [m.uci.slice(0, 2) as Key, m.uci.slice(2, 4) as Key],
    drawable: { autoShapes: [] },
  });
  $('barraBrancas').style.height = '50%';
  $('valorAval').textContent = '';
  $('legendaSetas').textContent = '';
  const material = materialFromFen(m.fen);
  const baseBrancas = orientation === 'white';
  showMaterial($('jogadorBase'), material, baseBrancas ? 'white' : 'black');
  showMaterial($('jogadorTopo'), material, baseBrancas ? 'black' : 'white');
  for (const b of $('lances').querySelectorAll<HTMLButtonElement>('button')) b.classList.remove('atual');
  const botao = varButtons.get(m);
  botao?.classList.add('atual');
  botao?.scrollIntoView({ block: 'nearest' });
  updatePositionActions(m.fen, undefined);
  $('perguntasLance').hidden = true;
  const com = $('comentarioLance');
  const rotulo = makeElement('div', 'meu');
  rotulo.append(makeElement('b', undefined, t('ui.moves.variation_label')));
  com.replaceChildren(...(m.comment ? [makeElement('div', undefined, m.comment)] : []), rotulo);
  com.classList.remove('vazio', 'critico');
  syncTopTabs();
}

/** Arrow keys inside a variation: step along the line; before its first move, back to the game. */
function stepLine(delta: number): void {
  if (!varState) return;
  const { line, index, back } = varState;
  if (delta < 0) {
    if (index > 0) openLine(line, index - 1, back);
    else back();
  } else if (index < line.length - 1) openLine(line, index + 1, back);
}

function drawChart(d: GameDetail): void {
  const box = $('graficoAval');
  const n = d.moves.length;
  const temAval = d.moves.some((l) => l.evaluation);
  box.hidden = !temAval;
  $('fonteAval').textContent = sourceText(d);
  if (!temAval) return;

  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${n} 100`);
  svg.setAttribute('preserveAspectRatio', 'none');

  // white area: the lower part represents White's advantage
  const y = (l?: { evaluation?: Evaluation }) => (100 * (1 - whiteSide(l?.evaluation))).toFixed(1);
  const pointList = d.moves.map((l, i) => `${i + 1},${y(l)}`);
  const area = document.createElementNS(NS, 'polygon');
  area.setAttribute('class', 'area');
  area.setAttribute('points', `0,${y(d.moves[0])} ${pointList.join(' ')} ${n},100 0,100`);
  svg.append(area);

  const meio = document.createElementNS(NS, 'line');
  meio.setAttribute('class', 'meio');
  meio.setAttribute('x1', '0');
  meio.setAttribute('x2', String(n));
  meio.setAttribute('y1', '50');
  meio.setAttribute('y2', '50');
  svg.append(meio);

  for (const l of d.moves) {
    if (!isCritical(l)) continue;
    const m = document.createElementNS(NS, 'line');
    m.setAttribute('class', 'critico');
    m.setAttribute('x1', String(l.ply));
    m.setAttribute('x2', String(l.ply));
    m.setAttribute('y1', '0');
    m.setAttribute('y2', '100');
    svg.append(m);
  }

  const current = document.createElementNS(NS, 'line');
  current.setAttribute('class', 'atual');
  current.setAttribute('id', 'marcaAtual');
  current.setAttribute('y1', '0');
  current.setAttribute('y2', '100');
  svg.append(current);

  svg.addEventListener('click', (e) => {
    const r = svg.getBoundingClientRect();
    goTo(Math.max(1, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))));
  });
  box.replaceChildren(svg);
}

/** Beside the board: the name of the opening as far as the move on the board, read from the moves themselves. */
function showOpening(): void {
  const found = detail && openingAt(detail.moves, ply);
  const text = found ? `${found.eco} · ${found.name}` : '';
  $('nomeAbertura').textContent = text;
  $('nomeAbertura').title = text ? `${t('ui.info.opening')}: ${text}` : '';
}

function goTo(novo: number): void {
  if (!detail) return;
  varState = undefined;
  if (mine) void keepMine();
  ply = Math.max(0, Math.min(detail.moves.length, novo));
  const lance = ply > 0 ? detail.moves[ply - 1] : undefined;
  const fen = lance?.fen ?? detail.initialFen;

  if (!board) {
    board = Chessground($('tabuleiro'), {
      coordinates: true,
      animation: { enabled: true, duration: 140 },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      drawable: { enabled: false, visible: true },
    });
  }
  // turn the board before anything else: turning rebuilds its layers, and a redraw already queued for the old ones
  // would draw the arrows there and leave the new board without them
  if (board.state.orientation !== orientation) board.set({ orientation });
  lockBoard(); // moving to another position ends a try
  const ultimo: Key[] | undefined = lance ? [lance.uci.slice(0, 2) as Key, lance.uci.slice(2, 4) as Key] : undefined;
  board.set({
    fen,
    orientation: orientation,
    turnColor: fen.split(' ')[1] === 'b' ? 'black' : 'white',
    check: lance ? /[+#]/.test(lance.san) : false,
    lastMove: ultimo,
  });

  showOpening();

  const aval = lance?.evaluation;
  $('barraBrancas').style.height = `${(whiteSide(aval) * 100).toFixed(1)}%`;
  $('valorAval').textContent = evaluationText(aval);

  const material = materialFromFen(fen);
  const baseBrancas = orientation === 'white';
  showMaterial($('jogadorBase'), material, baseBrancas ? 'white' : 'black');
  showMaterial($('jogadorTopo'), material, baseBrancas ? 'black' : 'white');

  for (const b of $('lances').querySelectorAll<HTMLButtonElement>('button')) {
    const current = Number(b.dataset['ply']) === ply;
    b.classList.toggle('atual', current);
    if (current) b.scrollIntoView({ block: 'nearest' });
  }

  const marca = document.getElementById('marcaAtual');
  if (marca) {
    marca.setAttribute('x1', String(ply));
    marca.setAttribute('x2', String(ply));
  }

  updatePositionActions(fen, lance);
  endMine();
  updateArrows();

  const com = $('comentarioLance');
  // the PGN's own comment stays as it came; what the program writes when analyzing is translated on the spot
  const text = lance?.comment ?? (lance && isRivalMove(lance) ? rivalComment(lance) : lance?.appComment?.map((m) => say(speak(m, lance.side))).join(' '));
  const meu = lance ? detail.annotation?.comments?.[String(lance.ply)] : undefined;
  const principal = makeElement('div', undefined, text ?? (meu ? '' : lance ? t('ui.moves.no_comment') : t('ui.moves.use_arrows')));
  com.replaceChildren(...(principal.textContent ? [principal] : []));
  if (meu) {
    const p = makeElement('div', 'meu');
    p.append(makeElement('b', undefined, t('ui.moves.your_comment')), document.createTextNode(meu));
    com.append(p);
  }
  // what other people wrote about this move (or, before the first move, about the game)
  const deles = detail.annotation?.friendNotes?.[String(lance?.ply ?? 0)]?.split('\n') ?? [];
  for (const linha of deles) {
    const p = makeElement('div', 'meu');
    const corte = linha.indexOf(': ');
    p.append(makeElement('b', undefined, linha.slice(0, corte + 2)), document.createTextNode(linha.slice(corte + 2)));
    com.append(p);
  }
  if (lance?.deep) com.append(deepNote(lance));
  com.classList.toggle('vazio', !text && !meu && !lance?.deep && deles.length === 0);
  com.classList.toggle('critico', Boolean(text?.includes('★')) || Boolean(lance?.nags.includes(4)));
  drawBlind();
  drawQuestions();
}

/**
 * The ready-made questions about a serious mistake: the player clicks and sees the engine's answer, with no invented
 * text.
 */
let openQuestion: { ply: number; id: string } | undefined;

/** What follows the move the engine saw instead of resigning, by position: asked once, as soon as the question shows, so the game PDF has it too. */
const resignLines = new Map<string, ForcingLine | 'asking'>();

function resignLineText(fen: string): string[] {
  const line = resignLines.get(fen);
  if (!line || line === 'asking' || line.moves.length === 0) return [];
  let number = Number(fen.split(' ')[5]);
  let white = fen.split(' ')[1] === 'w';
  const moves = line.moves.map((san, i) => {
    const text = `${white ? `${number}.` : i === 0 ? `${number}...` : ''}${showMoves(san)}`;
    if (!white) number++;
    white = !white;
    return text;
  });
  const placement = line.fen.split(' ')[0]!;
  const count = (piece: string): number => placement.split(piece).length - 1;
  const pieces = (set: string, symbols: string): string => [...set].map((p, i) => symbols[i]!.repeat(count(p))).join('');
  return [
    t('ans.resign_line', { line: moves.join(' ') }),
    t('ans.resign_material', { white: pieces('QRBN', '♕♖♗♘') || '–', wp: count('P'), black: pieces('qrbn', '♛♜♝♞') || '–', bp: count('p') }),
  ];
}

function askResignLine(fen: string, uci: string): void {
  if (resignLines.has(fen)) return;
  resignLines.set(fen, 'asking');
  window.api.engineLine(fen, uci).then(
    (line) => {
      resignLines.set(fen, line);
      drawQuestions();
    },
    // no engine to ask: the answer stays as it was, and it may be asked again
    () => resignLines.delete(fen),
  );
}

function drawQuestions(): void {
  const box = $('perguntasLance');
  // the questions are in the first person ("what should I have played?"): only on my own moves (and on my resignation)
  const lanceAtual = detail && ply > 0 ? detail.moves[ply - 1] : undefined;
  const lista = detail && ply > 0 ? questionsForMove(detail, ply).filter((p) => p.id === 'resign' || !(lanceAtual && isRivalMove(lanceAtual))) : [];
  box.hidden = lista.length === 0;
  if (lista.length === 0) {
    syncTopTabs();
    return;
  }
  const aberta = openQuestion?.ply === ply ? openQuestion.id : undefined;
  const itens: HTMLElement[] = [makeElement('h4', undefined, t('ask.title'))];
  for (const p of lista) {
    const botao = makeElement('button', 'pergunta', say(speak(p.question, lanceAtual?.side ?? 'white')));
    botao.type = 'button';
    botao.setAttribute('aria-expanded', String(p.id === aberta));
    botao.addEventListener('click', () => {
      openQuestion = p.id === aberta ? undefined : { ply, id: p.id };
      drawQuestions();
    });
    itens.push(botao);
    if (p.id === 'resign' && lanceAtual?.refutationUci) askResignLine(lanceAtual.fen, lanceAtual.refutationUci);
    if (p.id === aberta) {
      const answer = makeElement('div', 'resposta-pergunta', p.answer.map((m) => say(speak(m, lanceAtual?.side ?? 'white'))).join(' '));
      if (p.id === 'resign' && lanceAtual) {
        for (const text of resignLineText(lanceAtual.fen)) answer.append(makeElement('p', undefined, text));
      }
      itens.push(answer);
    }
  }
  box.replaceChildren(...itens);
  syncTopTabs();
}

/* ---------- the tabs of the top block (Zen mode): critical moments, missed mates, chances, questions ---------- */

let topTab: string | undefined;

function syncTopTabs(): void {
  const bloco = $('blocoPerguntas');
  const counts: Record<string, number> = {
    critical: $('topoCriticos').querySelectorAll('button').length,
    mates: $('topoMates').querySelectorAll('button').length,
    chances: $('topoChances').querySelectorAll('button').length,
    questions: $('perguntasLance').hidden ? 0 : $('perguntasLance').querySelectorAll('button.pergunta').length,
  };
  const labels: Record<string, string> = {
    critical: t('ui.top.critical', { n: counts['critical']! }),
    mates: t('ui.top.mates', { n: counts['mates']! }),
    chances: t('ui.top.chances', { n: counts['chances']! }),
    questions: t('ui.top.questions', { n: counts['questions']! }),
  };
  const buttons = [...$('abasTopo').querySelectorAll<HTMLButtonElement>('button[data-topo]')];
  for (const b of buttons) {
    b.textContent = labels[b.dataset['topo']!]!;
    b.hidden = counts[b.dataset['topo']!] === 0;
  }
  const visible = buttons.filter((b) => !b.hidden).map((b) => b.dataset['topo']!);
  // the questions come first when the move has them (a mistake of mine); otherwise the critical moments
  const chosen = topTab && visible.includes(topTab) ? topTab : visible.includes('questions') ? 'questions' : (visible[0] ?? '');
  bloco.dataset['topo'] = chosen;
  for (const b of buttons) {
    b.classList.toggle('ativa', b.dataset['topo'] === chosen);
    b.setAttribute('aria-selected', String(b.dataset['topo'] === chosen));
  }
  $('abasTopo').hidden = visible.length === 0;
}

/* ---------- mistake arrows: what the player did not see ---------- */

let setasLigadas = (() => {
  try {
    return localStorage.getItem('setasErro') !== '0';
  } catch {
    return true;
  }
})();

/** A "flagrant" move: a mistake (-1 pawn or more) by the analysis, or marked ? / ?? in the PGN. */
const flagrant = (l?: MoveDetail): boolean =>
  Boolean(l && ((l.loss ?? 0) >= 100 || l.nags.includes(2) || l.nags.includes(4)));

const arrowButton = (uci: string, brush: string): DrawShape => ({ orig: uci.slice(0, 2) as Key, dest: uci.slice(2, 4) as Key, brush });

/**
 * Before the mistake: green = the best move, yellow = the move played. After the mistake: red = what the opponent
 * could do (the engine's best reply; without analysis, the one actually played).
 */
function updateArrows(): void {
  // with the screen hidden the board has zero size and the arrows would come out with NaN coordinates
  if (!board || !detail || $('viewPartidas').hidden) return;
  const formas: DrawShape[] = [];
  let legenda = '';
  if (setasLigadas && !blind) {
    const depois = ply > 0 ? detail.moves[ply - 1] : undefined;
    const proximo = detail.moves[ply];
    // last position of a resigned game: green = the move the engine saw instead of resigning
    const desistida = depois && !proximo && depois.refutationUci && questionsForMove(detail, ply).some((p) => p.id === 'resign');
    if (desistida) {
      formas.push(arrowButton(depois.refutationUci!, 'green'));
      legenda = t('ui.arrows.green_resign');
    } else if (proximo && flagrant(proximo)) {
      if (proximo.bestUci) formas.push(arrowButton(proximo.bestUci, 'green'));
      formas.push(arrowButton(proximo.uci, 'yellow'));
      legenda = proximo.bestUci ? t('ui.arrows.green_yellow') : t('ui.arrows.yellow_only');
    } else if (depois && flagrant(depois)) {
      const resposta = depois.refutationUci ?? proximo?.uci;
      if (resposta && isRivalMove(depois)) {
        // the opponent's mistake: the engine's best reply is MY best move
        formas.push(arrowButton(resposta, 'green'));
        legenda = t('ui.arrows.green_reply');
      } else if (resposta) {
        formas.push(arrowButton(resposta, 'red'));
        legenda = depois.refutationUci ? t('ui.arrows.red_engine') : t('ui.arrows.red_played');
      }
    }
  }
  board.set({ drawable: { autoShapes: formas } });
  $('legendaSetas').textContent = legenda;
}

/** Called when the Games screen appears again: the board re-measures its space and the arrows are drawn again. */
export function onShowGames(): void {
  board?.redrawAll();
  updateArrows();
}

/* ---------- play from the position ---------- */

const turnColor = (fen: string): 'w' | 'b' => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/**
 * Shows "Continue from here" whenever the game is not over, and "Play the best" when the analysis has another move.
 */
function updatePositionActions(fen: string, lance: MoveDetail | undefined): void {
  let acabou = false;
  try {
    acabou = new Chess(fen).isGameOver();
  } catch {
    acabou = true;
  }
  $<HTMLButtonElement>('btnContinuar').disabled = acabou;
  const melhor = $<HTMLButtonElement>('btnJogarMelhor');
  const tem = Boolean(lance?.best && lance.bestUci) && !(lance && isRivalMove(lance));
  melhor.hidden = !tem;
  if (tem) melhor.textContent = t('ui.from.play_best', { best: lance!.best! });
}

function gameName(): string {
  const r = findGame((p) => p.id === selected);
  return r ? `${r.white} – ${r.black}` : t('ui.analysis.game_fallback');
}

function askContinue(): void {
  if (!detail) return;
  const emVariante = varState?.line[varState.index];
  const lance = ply > 0 ? detail.moves[ply - 1] : undefined;
  const fen = mine ? playLine(mine.ply, mine.moves).fen : (emVariante?.fen ?? lance?.fen ?? detail.initialFen);
  const dele = emVariante ?? lance;
  const onde = dele ? t('ui.from.after', { move: `${dele.number}${dele.side === 'white' ? '.' : '...'}${dele.san}` }) : t('ui.from.start');
  onPlayFromHere({ fen, initialMoves: [], description: t('ui.from.desc', { game: gameName(), where: onde }), color: turnColor(fen) });
}

function askPlayBest(): void {
  if (!detail || ply < 1) return;
  const lance = detail.moves[ply - 1];
  if (!lance?.bestUci || !lance.best) return;
  const fenAntes = ply === 1 ? detail.initialFen : detail.moves[ply - 2]!.fen;
  const num = `${lance.number}${lance.side === 'white' ? '.' : '...'}`;
  onPlayFromHere({
    fen: fenAntes,
    initialMoves: [lance.bestUci],
    description: t('ui.from.best_desc', { game: gameName(), best: lance.best, move: `${num}${lance.san}` }),
    color: turnColor(fenAntes),
  });
}

/* ---------- annotate first, check later: the engine is hidden while I write what I think ---------- */

let blind = false;
let thoughtTimer: ReturnType<typeof setTimeout> | undefined;
/** What was typed and not yet saved, with the game and move it belongs to (the screen may already show another). */
let pendingThought: { id: string; ply: number; text: string } | undefined;

function refreshBlind(): void {
  $('viewPartidas').classList.toggle('cego', blind);
  $('btnCego').setAttribute('aria-pressed', String(blind));
  $('caixaCega').hidden = !blind;
}

/** The note box for the move on the board, and how many moves of this game already have one. */
function drawBlind(): void {
  resetLine();
  if (!blind || !detail) return;
  const lance = ply > 0 ? detail.moves[ply - 1] : undefined;
  const box = $<HTMLTextAreaElement>('txtPensei');
  $('textoDica').hidden = true; // a new move: the hint waits to be asked for again
  $('textoTentativa').hidden = true;
  // only on my own moves, in games the app analyzed
  $('btnTentar').hidden = !lance?.alternatives?.length || isRivalMove(lance);
  $<HTMLButtonElement>('btnDica').disabled = !lance;
  box.disabled = !lance;
  box.value = lance ? (detail.annotation?.comments?.[String(lance.ply)] ?? '') : '';
  $('cegoRotulo').textContent = lance
    ? t('ui.blind.label', { move: `${lance.number}${lance.side === 'white' ? '.' : '...'}${lance.san}` })
    : t('ui.blind.start');
  $('cegoContagem').textContent = t('ui.blind.count', { count: Object.keys(detail.annotation?.comments ?? {}).length });
}

function showHint(): void {
  if (!detail || ply === 0) return;
  // on the opponent's move there is nothing of mine to train: the general questions
  const lance = detail.moves[ply - 1]!;
  $('textoDica').textContent = t(isRivalMove(lance) ? 'hint.general' : hintFor(detail, ply));
  $('textoDica').hidden = false;
}

/* ---------- "what would I play now?": back to before the move, play it on the board, one sentence of answer ---------- */

/* ---------- "try a variation": both sides on the board, with my own explanation, saved with the game ---------- */

/** The variation being played: its place in the saved list (-1 until the first move) and what it holds. */
let mine: { index: number; ply: number; moves: string[]; at: number; text: string; game: string } | undefined;
let mineTimer: number | undefined;

/** The positions of a variation and its moves written the usual way, as far as they are legal. */
function playLine(ply: number, moves: string[]): { fen: string; written: string[] } {
  const start = ply > 0 ? detail!.moves[ply - 1]!.fen : detail!.initialFen;
  const chess = new Chess(start);
  const written: string[] = [];
  for (const uci of moves) {
    const number = Number(chess.fen().split(' ')[5]);
    const white = chess.turn() === 'w';
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      written.push(`${white ? `${number}.` : written.length === 0 ? `${number}...` : ''}${showMoves(m.san)}`);
    } catch {
      break;
    }
  }
  return { fen: chess.fen(), written };
}

function drawMine(): void {
  if (!mine || !board) return;
  const { written } = playLine(mine.ply, mine.moves);
  const shown = mine.moves.slice(0, mine.at); // the arrows walk the line without erasing it
  const { fen } = playLine(mine.ply, shown);
  // each move is a button: the one on the board is marked, and a click goes to it
  $('varLances').replaceChildren(
    ...written.map((move, i) => {
      const button = makeElement('button', i === mine!.at - 1 ? 'lance-var atual' : 'lance-var', move);
      button.type = 'button';
      button.addEventListener('click', () => stepMine(i + 1 - mine!.at));
      return button;
    }),
  );
  $<HTMLButtonElement>('varDesfazer').disabled = mine.moves.length === 0;
  showToPlay(fen, shown.at(-1), (from, to) => {
    if (!mine) return;
    const played = movedUci(from, to, []);
    // the same move as before only walks forward; a different one rewrites the line from here
    if (mine.moves[mine.at] !== played) mine.moves.splice(mine.at, mine.moves.length, played);
    mine.at++;
    drawMine();
    void keepMine();
  });
}

/** Saves the current variation: replaces its own entry, adds it at the first move, removes it when left empty. */
async function keepMine(): Promise<void> {
  window.clearTimeout(mineTimer);
  if (!mine || !detail || mine.game !== selected) return;
  const list = [...(detail.annotation?.variations ?? [])];
  const entry = { ply: mine.ply, moves: [...mine.moves], text: mine.text };
  if (mine.moves.length === 0 && !mine.text.trim()) {
    if (mine.index < 0) return;
    list.splice(mine.index, 1);
    mine.index = -1;
  } else if (mine.index < 0) {
    mine.index = list.push(entry) - 1;
  } else {
    list[mine.index] = entry;
  }
  // kept in memory at once, so the next move builds on this list and not on the one still being written
  detail.annotation = { ...(detail.annotation ?? { tags: [], notes: '' }), variations: list };
  await saveAnnotation({ variations: list });
}

function stepMine(by: number): void {
  if (!mine) return;
  mine.at = Math.max(0, Math.min(mine.moves.length, mine.at + by));
  drawMine();
}

function startMine(index = -1): void {
  if (!detail || !selected) return;
  const saved = detail.annotation?.variations?.[index];
  if (saved && saved.ply !== ply) goTo(saved.ply);
  else goTo(ply);
  mine = saved
    ? { index, ply: saved.ply, moves: [...saved.moves], at: saved.moves.length, text: saved.text, game: selected }
    : { index: -1, ply, moves: [], at: 0, text: '', game: selected };
  $<HTMLTextAreaElement>('varTexto').value = mine.text;
  $('painelVariante').hidden = false;
  $('minhasVariantes').hidden = true;
  $<HTMLButtonElement>('btnVariante').hidden = true;
  drawMine();
}

/** Leaves the mode (what was played stays saved) and lists the variations that start at the position on the board. */
function endMine(): void {
  if (mineTimer !== undefined && mine) void keepMine();
  mine = undefined;
  $('painelVariante').hidden = true;
  $<HTMLButtonElement>('btnVariante').hidden = false;
  const box = $('minhasVariantes');
  const here = (detail?.annotation?.variations ?? []).map((v, index) => ({ v, index })).filter(({ v }) => v.ply === ply);
  box.replaceChildren(
    ...here.map(({ v, index }) => {
      const button = makeElement('button', 'variante-guardada');
      button.type = 'button';
      button.append(makeElement('span', 'lances-guardados', playLine(v.ply, v.moves).written.join(' ')), v.text ? ` — ${v.text}` : '');
      button.addEventListener('click', () => startMine(index));
      return button;
    }),
  );
  box.hidden = here.length === 0;
}

function bindMine(): void {
  $('btnVariante').addEventListener('click', () => startMine());
  $('varPronto').addEventListener('click', () => {
    void keepMine();
    goTo(ply);
  });
  $('varDesfazer').addEventListener('click', () => {
    if (!mine || mine.moves.length === 0) return;
    mine.moves.pop();
    mine.at = Math.min(mine.at, mine.moves.length);
    drawMine();
    void keepMine();
  });
  $('varApagar').addEventListener('click', () => {
    if (!mine || !window.confirm(t('ui.var.delete_ask'))) return;
    mine.moves = [];
    mine.at = 0;
    mine.text = '';
    void keepMine();
    goTo(ply);
  });
  $<HTMLTextAreaElement>('varTexto').addEventListener('input', () => {
    if (!mine) return;
    mine.text = $<HTMLTextAreaElement>('varTexto').value;
    window.clearTimeout(mineTimer);
    mineTimer = window.setTimeout(() => void keepMine(), 600);
  });
}

function lockBoard(): void {
  board?.set({ movable: { free: false, color: undefined, dests: new Map() }, draggable: { enabled: false }, selectable: { enabled: false } });
  board?.selectSquare(null);
}

/** Shows the position before the move on the board and lets the side that moved play there. */
function showBefore(): void {
  if (!detail || !board || ply === 0) return;
  const lance = detail.moves[ply - 1]!;
  const fen = ply === 1 ? detail.initialFen : detail.moves[ply - 2]!.fen;
  const previous = ply > 1 ? detail.moves[ply - 2] : undefined;
  showToPlay(fen, previous?.uci, (from, to) => tried(lance, from, to));
}

/** A position on the board, waiting for the side to move to play. */
function showToPlay(fen: string, lastUci: string | undefined, played: (from: Key, to: Key) => void): void {
  if (!board) return;
  const chess = new Chess(fen);
  const dests = new Map<Key, Key[]>();
  for (const m of chess.moves({ verbose: true })) dests.set(m.from as Key, [...(dests.get(m.from as Key) ?? []), m.to as Key]);
  const color = chess.turn() === 'w' ? 'white' : 'black';
  board.set({
    fen,
    turnColor: color,
    check: chess.inCheck(),
    lastMove: lastUci ? [lastUci.slice(0, 2) as Key, lastUci.slice(2, 4) as Key] : undefined,
    movable: { free: false, color, dests, events: { after: played } },
    draggable: { enabled: true },
    selectable: { enabled: true },
    drawable: { autoShapes: [] },
  });
}

/** The move just made on the board; a promotion takes the piece of a known move for these squares, or a queen. */
function movedUci(from: Key, to: Key, knownMoves: string[]): string {
  const known = knownMoves.find((u) => u.startsWith(from + to) && u.length === 5);
  const promotes = board?.state.pieces.get(to)?.role === 'pawn' && (to[1] === '8' || to[1] === '1');
  return from + to + (promotes ? (known?.[4] ?? 'q') : '');
}

function sayTry(text: string): void {
  $('textoTentativa').textContent = text;
  $('textoTentativa').hidden = false;
}

function tried(lance: MoveDetail, from: Key, to: Key): void {
  const uci = movedUci(from, to, [...(lance.alternatives ?? []).map((a) => a.uci), lance.uci]);
  const verdict = judgeTry(lance, uci);
  sayTry(t(verdict));
  if (solved(verdict)) {
    lockBoard();
    const fen = ply === 1 ? detail!.initialFen : detail!.moves[ply - 2]!.fen;
    offerNext(fen, uci);
  } else {
    const at = ply;
    setTimeout(() => {
      if (blind && ply === at) showBefore(); // the piece goes back, for another try
    }, 900);
  }
}

/* ---------- one step further (optional): after the right move, the reply comes and I choose the next one ---------- */

/** Grows at every change of position, so a late answer or timer of an older one is ignored. */
let lineRun = 0;

function resetLine(): void {
  lineRun++;
  $('btnSequencia').hidden = true;
}

function nextButton(label: string, action: () => void): void {
  const button = $<HTMLButtonElement>('btnSequencia');
  button.textContent = label;
  button.disabled = false;
  button.hidden = false;
  button.onclick = action;
}

function offerNext(fen: string, uci: string): void {
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (!chess.isGameOver()) nextButton(t('ui.try.next'), () => void playReply(fen, uci));
}

async function playReply(fen: string, uci: string): Promise<void> {
  const run = ++lineRun;
  $<HTMLButtonElement>('btnSequencia').disabled = true;
  sayTry(t('try.thinking'));
  let next: Continuation;
  try {
    next = await window.api.continueLine(fen, uci);
  } catch (e) {
    if (run !== lineRun) return;
    sayTry(message(e));
    $<HTMLButtonElement>('btnSequencia').disabled = false;
    return;
  }
  if (run !== lineRun) return;
  $('btnSequencia').hidden = true;
  const { reply, fen: after, alternatives } = next;
  if (!reply || !after || alternatives.length === 0) {
    sayTry(t('try.line_over'));
    return;
  }
  const ask = (): void => showToPlay(after, reply.uci, answered);
  const reveal = (): void => {
    lineRun++; // a pending "put the piece back" must not undo the answer
    const best = alternatives[0]!;
    ask();
    lockBoard();
    board?.set({ drawable: { autoShapes: [{ orig: best.uci.slice(0, 2) as Key, dest: best.uci.slice(2, 4) as Key, brush: 'green' }] } });
    sayTry(t('try.next_answer', { san: best.san }));
    $('btnSequencia').hidden = true;
  };
  const answered = (from: Key, to: Key): void => {
    const verdict = judgeTry({ alternatives, uci: '' }, movedUci(from, to, alternatives.map((a) => a.uci)));
    if (solved(verdict)) {
      sayTry(t(verdict));
      lockBoard();
      $('btnSequencia').hidden = true;
      return;
    }
    sayTry(t('try.next_no'));
    nextButton(t('ui.try.reveal'), reveal);
    const at = lineRun;
    setTimeout(() => {
      if (blind && lineRun === at) ask();
    }, 900);
  };
  sayTry(t('try.next_ask', { san: reply.san }));
  ask();
}

/** The move a try was started on: checking with the engine afterwards goes back to before it, where the arrows are. */
let triedPly = 0;

export function tryAnother(): void {
  const lance = detail && ply > 0 ? detail.moves[ply - 1] : undefined;
  if (!blind || !lance?.alternatives?.length || isRivalMove(lance)) return;
  triedPly = ply;
  resetLine();
  sayTry(t('try.ask'));
  showBefore();
}

async function saveThought(): Promise<void> {
  clearTimeout(thoughtTimer);
  const p = pendingThought;
  pendingThought = undefined;
  if (!p) return;
  try {
    const atual = p.id === selected ? detail?.annotation : undefined;
    const comments = { ...(atual ?? (await window.api.detail(p.id)).annotation)?.comments, [String(p.ply)]: p.text };
    const nova = await window.api.annotations.save(p.id, { comments });
    if (p.id !== selected || !detail) return;
    detail.annotation = nova;
    $('cegoContagem').textContent = t('ui.blind.count', { count: Object.keys(nova.comments ?? {}).length });
  } catch (e) {
    notice(t('ui.not_saved', { reason: message(e) }), true);
  }
}

function typedThought(): void {
  const lance = ply > 0 ? detail?.moves[ply - 1] : undefined;
  if (!selected || !lance) return;
  pendingThought = { id: selected, ply: lance.ply, text: $<HTMLTextAreaElement>('txtPensei').value };
  clearTimeout(thoughtTimer);
  thoughtTimer = setTimeout(() => void saveThought(), 700);
}

/** Turns the mode on or off; checking with the engine is turning it off, on the same move. */
export async function setBlind(on: boolean): Promise<void> {
  await saveThought(); // what was typed shows up beside the engine's reading
  blind = on;
  refreshBlind();
  if (!detail) return;
  if (blind) {
    if (chosenTab === 'resumo' || chosenTab === 'criticos') chosenTab = 'lances';
    showTab(chosenTab ?? 'lances');
  }
  goTo(ply);
  window.dispatchEvent(new Event('resize')); // the evaluation chart comes and goes: the board measures itself again
}

/* ---------- deepening the critical moves ---------- */

let deepening = false;

/** The "Deepen critical moves" row: only for games analyzed by the app that have something to deepen. */
function updateDeepRow(): void {
  const ok = Boolean(detail && detail.evaluationSource === 'analise' && criticalForDeepening(detail).length > 0);
  $('linhaProfundo').hidden = !ok && !deepening;
}

/** The deeper reading of a move, written next to the first one, with the verdict of the comparison. */
function deepNote(l: MoveDetail): HTMLElement {
  const dp = l.deep!;
  const arrow = say(stateArrow(moverEvaluation(dp.evalBefore, l.side), moverEvaluation(dp.evalAfter, l.side)));
  const partes = [t('ui.deep.line', { depth: dp.depth, arrow })];
  if (dp.best) partes.push(t('ui.deep.best', { best: dp.best }));
  const veredito = deepVerdict(l);
  if (veredito) partes.push(t(('ui.deep.verdict_' + veredito) as TextKey));
  return makeElement('div', 'profundo', partes.join(' '));
}

async function deepenNow(): Promise<void> {
  if (deepening) {
    void window.api.analysis.cancelDeep();
    return;
  }
  if (!selected) return;
  deepening = true;
  const botao = $('btnAprofundarCriticos');
  botao.textContent = t('ui.deep.cancel');
  try {
    const n = await window.api.analysis.deepen(selected, Number($<HTMLSelectElement>('selProfundidade').value));
    notice(t('ui.deep.done', { count: n }));
  } catch (e) {
    notice(e instanceof Error ? message(e) : t('ui.error.unknown'), true);
  } finally {
    deepening = false;
    botao.textContent = t('ui.deep.button');
    $('avisoProg').hidden = true;
  }
}

/* ---------- zen mode: no game list; the board (with the chart under it) and a wider column of explanations ---------- */

const ZEN_KEY = 'zenMode';
let zen = (() => {
  try {
    return localStorage.getItem(ZEN_KEY) === '1';
  } catch {
    return false;
  }
})();

function refreshZen(): void {
  // with no game open there is nothing to be "zen" about: the list stays, or the screen would be empty
  $('viewPartidas').classList.toggle('zen', zen && !$('areaPartida').hidden);
  $('btnZen').setAttribute('aria-pressed', String(zen));
  refreshSides();
}

/** With no game open, the middle column is the red side and the third one the green side. An empty library keeps the mascot. */
function refreshSides(): void {
  const noGame = $('areaPartida').hidden;
  const some = allGames.length > 0;
  $('vazioPartida').hidden = !noGame || some;
  $('painelVermelho').hidden = !noGame || !some;
  $('viewPartidas').classList.toggle('dois-paineis', noGame && some);
}

function toggleZen(): void {
  zen = !zen;
  try {
    localStorage.setItem(ZEN_KEY, zen ? '1' : '0');
  } catch {
    /* without storage the choice only lasts until the app closes */
  }
  refreshZen();
  // in zen mode the critical moments sit beside the questions, so their tab goes away
  if (zen && chosenTab === 'criticos') {
    chosenTab = 'resumo';
    showTab('resumo');
  }
  window.dispatchEvent(new Event('resize')); // the board and the arrows measure themselves again
}

function flip(): void {
  orientation = orientation === 'white' ? 'black' : 'white';
  if (!detail) return;
  const resumo = findGame((p) => p.id === selected);
  fillPlayers(detail, resumo);
  drawMoves(detail); // the words follow the side at the bottom of the board
  goTo(ply);
}

/* ---------- bar between the explanations and the tabs: the user decides who gets more room ---------- */

const SPLIT_KEY = 'painelTopoPx';
const SPLIT_MIN = 60;
const SPLIT_BOTTOM = 260; // room that always stays for the buttons, the tabs and a few moves

function setSplit(px: number | null): void {
  const top = $('painelTopo');
  const panel = $('painelPartida');
  panel.classList.toggle('dividido', px !== null);
  if (px === null) top.style.height = '';
  else {
    const max = Math.max(SPLIT_MIN, $('colAnalise').clientHeight - SPLIT_BOTTOM);
    top.style.height = `${Math.round(Math.min(max, Math.max(SPLIT_MIN, px)))}px`;
  }
}

function saveSplit(): void {
  try {
    const h = $('painelTopo').style.height;
    if (h) localStorage.setItem(SPLIT_KEY, String(parseInt(h, 10)));
    else localStorage.removeItem(SPLIT_KEY);
  } catch {
    /* without storage the choice only lasts until the app closes */
  }
}

function initSplitter(): void {
  const bar = $('divisorPainel');
  let start: { y: number; height: number } | null = null;
  bar.addEventListener('pointerdown', (e) => {
    start = { y: e.clientY, height: $('painelTopo').offsetHeight };
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('arrastando');
    e.preventDefault();
  });
  bar.addEventListener('pointermove', (e) => {
    if (start && e.clientY !== start.y) setSplit(start.height + e.clientY - start.y);
  });
  const stop = () => {
    if (!start) return;
    start = null;
    bar.classList.remove('arrastando');
    saveSplit();
  };
  bar.addEventListener('pointerup', stop);
  bar.addEventListener('pointercancel', stop);
  bar.addEventListener('dblclick', () => {
    setSplit(null);
    saveSplit();
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
    setSplit($('painelTopo').offsetHeight + (e.key === 'ArrowUp' ? -40 : 40));
    saveSplit();
  });
  try {
    const saved = Number(localStorage.getItem(SPLIT_KEY));
    // the column is still hidden here, so the saved height is applied as it is
    if (saved > 0) {
      $('painelPartida').classList.add('dividido');
      $('painelTopo').style.height = `${saved}px`;
    }
  } catch {
    /* no storage: automatic */
  }
}

/* ---------- initialization ---------- */

export function initGames(): void {
  $('btnArquivos').addEventListener('click', () => void importWithPreview('arquivos'));
  $('btnPasta').addEventListener('click', () => void importWithPreview('pasta'));

  const dlg = $<HTMLDialogElement>('dlgColar');
  const txt = $<HTMLTextAreaElement>('txtPgn');
  $('btnColar').addEventListener('click', () => {
    txt.value = '';
    $<HTMLInputElement>('colarEstudo').checked = studyMode;
    dlg.showModal();
    txt.focus();
  });
  $('btnImportarTexto').addEventListener('click', () => {
    const text = txt.value;
    dlg.close();
    // a position alone (FEN, no moves) is not a game to keep: it can be played against the engine
    const fen = pastedPosition(text);
    if (fen) {
      if (window.confirm(t('ui.paste.fen_confirm'))) onPlayFromHere({ fen, initialMoves: [], description: t('ui.paste.fen_desc'), color: turnColor(fen) });
      return;
    }
    // a single pasted game opens at its last position: that is the position you want to see (and answer)
    const asStudy = $<HTMLInputElement>('colarEstudo').checked;
    if (text.trim()) void window.api.importText(text, asStudy).then(async (r) => {
      await afterImport(r);
      // a study pasted from the Games screen is not listed there: it stays in the Studies, to be opened from there
      if (r && r.read === 1 && r.openId && (!asStudy || studyMode)) await open(r.openId, asStudy ? 0 : Number.MAX_SAFE_INTEGER);
    });
  });

  $('busca').addEventListener('input', drawList);
  $('filtroOrigem').addEventListener('change', drawList);

  $('btnInicio').addEventListener('click', () => (mine ? stepMine(-mine.moves.length) : goTo(0)));
  $('btnAnterior').addEventListener('click', () => (mine ? stepMine(-1) : goTo(ply - 1)));
  $('btnProximo').addEventListener('click', () => (mine ? stepMine(1) : goTo(ply + 1)));
  $('btnFim').addEventListener('click', () => (mine ? stepMine(mine.moves.length) : goTo(Number.MAX_SAFE_INTEGER)));
  $('btnVirar').addEventListener('click', flip);
  $('btnZen').addEventListener('click', toggleZen);
  $('btnCego').addEventListener('click', () => void setBlind(!blind));
  $('btnConferir').addEventListener('click', () => {
    const back = triedPly === ply && ply > 0;
    triedPly = 0;
    // after a try, the position before the move shows the green arrow (the best) and the yellow one (what was played)
    void setBlind(false).then(() => {
      if (back) goTo(ply - 1);
    });
  });
  $('btnDica').addEventListener('click', showHint);
  $('btnTentar').addEventListener('click', tryAnother);
  $('txtPensei').addEventListener('input', typedThought);
  $('txtPensei').addEventListener('change', () => void saveThought());
  $('btnEditarPartida').addEventListener('click', startEdit);
  $('btnCancelarEdicao').addEventListener('click', () => showEdit(false));
  $('btnSalvarEdicao').addEventListener('click', () => void saveEdit());
  $('btnExcluirPartida').addEventListener('click', () => void deleteSelected());
  $('btnExportarPartida').addEventListener('click', () => void exportSelected());
  $('btnEstudo').addEventListener('click', () => void moveSelected());
  $('btnPdfPartida').addEventListener('click', gamePdf);
  $('btnAprofundarCriticos').addEventListener('click', () => void deepenNow());
  window.api.analysis.onDeepProgress(({ done, total }) => {
    notice(t('ui.deep.progress', { done, total }));
    noticeProgress(done, total);
  });
  refreshZen();
  initSplitter();

  const analyze = (ids: string[]) => {
    ids.forEach((id) => toAnalyze.add(id));
    void window.api.analysis.iniciar(ids).then(onQueueChange);
  };
  $<HTMLInputElement>('chkSetas').checked = setasLigadas;
  $('chkSetas').addEventListener('change', () => {
    setasLigadas = $<HTMLInputElement>('chkSetas').checked;
    try {
      localStorage.setItem('setasErro', setasLigadas ? '1' : '0');
    } catch {
      // no storage: it only lasts for this session
    }
    updateArrows();
  });
  $('btnContinuar').addEventListener('click', askContinue);
  bindMine();
  $('btnJogarMelhor').addEventListener('click', askPlayBest);
  $('abaLances').addEventListener('click', () => {
    chosenTab = 'lances';
    showTab('lances');
  });
  $('abaResumo').addEventListener('click', () => {
    chosenTab = 'resumo';
    showTab('resumo');
  });
  $('abaCriticos').addEventListener('click', () => {
    chosenTab = 'criticos';
    showTab('criticos');
  });
  $('abaNotas').addEventListener('click', () => {
    chosenTab = 'notas';
    showTab('notas');
  });
  $('abaFicha').addEventListener('click', () => {
    chosenTab = 'ficha';
    showTab('ficha');
  });
  $('filtroMeu').addEventListener('change', drawList);
  $('btnProximaDerrota').addEventListener('click', nextLoss);
  $('btnFechar').addEventListener('click', closeGame);
  for (const b of $('abasTopo').querySelectorAll<HTMLButtonElement>('button[data-topo]')) {
    b.addEventListener('click', () => {
      topTab = b.dataset['topo'];
      syncTopTabs();
    });
  }
  $('btnDesafio').addEventListener('click', () => void takeChallenge());
  for (const b of document.querySelectorAll<HTMLElement>('[data-ir-pagina]')) {
    b.addEventListener('click', () => document.dispatchEvent(new CustomEvent('blunderfind:ir', { detail: { page: b.dataset['irPagina'], tab: b.dataset['irAba'], est: b.dataset['irEst'] } })));
  }
  bindNotes();
  $('btnAceitarSugestao').addEventListener('click', () => {
    if (!currentSuggestion) return;
    const currentGames = detail?.annotation?.tags ?? [];
    if (!currentGames.includes(currentSuggestion.tag)) void saveAnnotation({ tags: [...currentGames, currentSuggestion.tag] });
  });
  void window.api.annotations.tags().then((e) => (tagsList = e));
  $('btnAnalisar').addEventListener('click', () => {
    if (selected) analyze([selected]);
  });
  // "without evaluation" = truly missing (not even the PGN brought an evaluation); "deepen" = optional (the PGN's
  // evaluation is already there)
  $('btnAnalisarTodas').addEventListener('click', () =>
    askAnalysis(
      allGames.filter((p) => !p.analyzed && p.evals === 0).map((p) => p.id),
      t('ui.analysis.missing_explain'),
    ),
  );
  $('btnAprofundar').addEventListener('click', () => void deepenWithChoice());
  $('btnCancelarAnalise').addEventListener('click', () => void window.api.analysis.cancel());
  window.api.aoAtualizarBiblioteca(({ done: feitas, total }) => {
    notice(t('ui.library.updating', { done: feitas, total }));
    noticeProgress(feitas, total);
  });
  window.api.aoProgressoImportacao(({ done: feitas, total }) => {
    notice(t('ui.import.progress', { done: feitas, total }));
    noticeProgress(feitas, total);
  });
  window.api.analysis.aoMudar(onQueueChange);
  window.api.analysis.aoConcluir((id) => void onAnalysisDone(id));
  void window.api.analysis.state().then(onQueueChange);

  document.addEventListener('keydown', (e) => {
    if ($('viewPartidas').hidden || !detail) return;
    const alvo = e.target as HTMLElement;
    if (alvo.closest('input, textarea, select') || $<HTMLDialogElement>('dlgColar').open) return;
    if (mine) {
      if (e.key === 'ArrowLeft') stepMine(-1);
      else if (e.key === 'ArrowRight') stepMine(1);
      else return;
    } else if (e.key === 'ArrowLeft') varState ? stepLine(-1) : goTo(ply - 1);
    else if (e.key === 'ArrowRight') varState ? stepLine(1) : goTo(ply + 1);
    else if (e.key === 'Home') goTo(0);
    else if (e.key === 'End') goTo(Number.MAX_SAFE_INTEGER);
    else if (e.key === 'f' || e.key === 'F') flip();
    else return;
    e.preventDefault();
  });

  // changing the language redoes everything the code wrote on screen (list, filters, homework, open game)
  onLanguageChange(() => {
    drawOriginFilter();
    drawList();
    updateHomework();
    updateAnalysisButtons();
    if (selected) void open(selected, ply);
  });

  void refreshGames();
}
