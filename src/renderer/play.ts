import { Chessground } from '@lichess-org/chessground';
import type { Key } from '@lichess-org/chessground/types';
import { Chess } from 'chess.js';
import {
  maiaElo, gameEnd, endBy, formatClock, parseTimeControl, buildPgn, pgnName,
  type TimeControl, type GameEnd, type PlayedMove,
} from '../core/game';
import type { EngineFamily, EngineConfig } from '../shared/api';
import { materialFromFen } from '../core/material';
import type { TextKey } from '../core/i18n';
import { refreshGames } from './games';
import { onLanguageChange, message, showMoves, t } from './language';
import { $, makeElement, showMaterial, type PositionRequest } from './ui';

type Cor = 'white' | 'black';

interface Jogo {
  chess: Chess;
  /** position the game started from, when it is not the initial one */
  initialFen?: string;
  myColor: Cor;
  timeControl: TimeControl | null;
  clocks: { w: number; b: number };
  /** instant (performance.now) of the last time the clock of the player to move was charged */
  marker: number;
  moves: PlayedMove[];
  ucis: string[];
  engineName: string;
  family: EngineFamily;
  elo?: string;
  myName: string;
  start: Date;
  finished: boolean;
  analyze: boolean;
  cg: ReturnType<typeof Chessground>;
  timer?: ReturnType<typeof setInterval>;
  /** changes with each request to the engine; the reply to an old request is discarded */
  request: number;
}

let game: Jogo | undefined;
let engines: EngineConfig[] = [];
let lastId: string | undefined;
let onView: (id: string) => void = () => undefined;
/** position chosen on the Games screen for the next game (it goes away after the game starts) */
let position: PositionRequest | undefined;

/**
 * Prepares the next game to start from a position of another game. Returns false if the user preferred not to leave
 * the game in progress.
 */
export function preparePosition(p: PositionRequest): boolean {
  if (game && !game.finished) {
    if (!window.confirm(t('ui.play.confirm_replace'))) return false;
    game.finished = true;
    void window.api.game.finish().catch(() => undefined);
  }
  if (game) backToSettings();
  position = p;
  $('jgPosicaoTexto').textContent = p.description;
  $('jgPosicao').hidden = false;
  $<HTMLSelectElement>('jgCor').value = p.color;
  startError();
  return true;
}

const MIN_WAIT_MS = 600; // keeps the engine from replying "instantly" and gives time to see the move
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const WITH_ELO: EngineFamily[] = ['stockfish', 'patricia', 'uci'];

const clear = (erro: unknown): string => message(erro);

/* ---------- game setup ---------- */

function engineOrder(m: EngineConfig): [number, number, string] {
  const nivel = Number(/(\d{4})/.exec(m.name)?.[1] ?? 0);
  return [m.family === 'maia' ? 0 : 1, nivel, m.name];
}

export async function refreshPlay(): Promise<void> {
  if (game && !game.finished) return; // does not touch the screen while a game is in progress
  engines = (await window.api.engines.list()).engines
    .slice()
    .sort((a, b) => {
      const [fa, na, sa] = engineOrder(a);
      const [fb, nb, sb] = engineOrder(b);
      return fa - fb || na - nb || sa.localeCompare(sb);
    });
  const sel = $<HTMLSelectElement>('jgMotor');
  const anterior = sel.value;
  sel.replaceChildren(...engines.map((m) => new Option(m.name, m.id)));
  if (engines.some((m) => m.id === anterior)) sel.value = anterior;
  $('jogoSemMotores').hidden = engines.length > 0;
  $<HTMLButtonElement>('jgComecar').disabled = engines.length === 0;
  await applyPreferences(sel.value === anterior && anterior !== '');
  showElo();
}

/** Shows again what was chosen last time (opponent, color, time, Elo and the analysis checkbox). */
async function applyPreferences(manterTela: boolean): Promise<void> {
  if (manterTela) return; // the user already touched it this session; do not undo their choice
  const { game: p } = await window.api.config.get();
  const sel = $<HTMLSelectElement>('jgMotor');
  if (p.engineId && engines.some((m) => m.id === p.engineId)) sel.value = p.engineId;
  $<HTMLSelectElement>('jgCor').value = p.color;
  const tempo = $<HTMLSelectElement>('jgTempo');
  if ([...tempo.options].some((o) => o.value === p.time)) tempo.value = p.time;
  $<HTMLInputElement>('jgElo').value = p.elo ? String(p.elo) : '';
  $<HTMLInputElement>('jgAnalisar').checked = p.analyze;
  if (position) $<HTMLSelectElement>('jgCor').value = position.color; // the chosen position decides the color
}

/** Saves the screen's current choice for next time. */
function savePreferences(): void {
  const elo = Number($<HTMLInputElement>('jgElo').value);
  void window.api.config.save({
    game: {
      engineId: $<HTMLSelectElement>('jgMotor').value || undefined,
      color: $<HTMLSelectElement>('jgCor').value as 'w' | 'b' | 'r',
      time: $<HTMLSelectElement>('jgTempo').value,
      elo: elo >= 1000 ? elo : undefined,
      analyze: $<HTMLInputElement>('jgAnalisar').checked,
    },
  });
}

function showElo(): void {
  const m = engines.find((x) => x.id === $<HTMLSelectElement>('jgMotor').value);
  $('jgEloCampo').hidden = !m || !WITH_ELO.includes(m.family);
}

function startError(texto?: string): void {
  const el = $('jgErro');
  el.textContent = texto ?? '';
  el.hidden = !texto;
}

function backToSettings(): void {
  game?.cg.destroy();
  if (game?.timer) clearInterval(game.timer);
  game = undefined;
  $('jogoArea').hidden = true;
  $('jogoConfig').hidden = false;
  $('jogoAcoes').hidden = true;
  $('jogoFim').hidden = true;
  $('lancesJogo').replaceChildren();
  $('jogoStatus').textContent = t('ui.play.status');
  void refreshPlay();
}

async function start(): Promise<void> {
  const motor = engines.find((m) => m.id === $<HTMLSelectElement>('jgMotor').value);
  if (!motor) return;
  startError();
  const botao = $<HTMLButtonElement>('jgComecar');
  botao.disabled = true;
  botao.textContent = t('ui.play.opening_engine');

  const escolha = $<HTMLSelectElement>('jgCor').value;
  const minhaCor: Cor = escolha === 'r' ? (Math.random() < 0.5 ? 'white' : 'black') : escolha === 'b' ? 'black' : 'white';
  const eloDigitado = WITH_ELO.includes(motor.family) ? Number($<HTMLInputElement>('jgElo').value) : 0;
  const elo = eloDigitado >= 1000 ? eloDigitado : undefined;
  const controle = parseTimeControl($<HTMLSelectElement>('jgTempo').value);

  try {
    const [aberto, config] = await Promise.all([
      window.api.game.iniciar({ engineId: motor.id, elo }),
      window.api.config.get(),
    ]);
    $('jogoConfig').hidden = true;
    $('jogoArea').hidden = false;
    $('jogoFim').hidden = true;
    $('jogoAcoes').hidden = false;

    const eloEngine = aberto.family === 'maia' ? maiaElo(aberto.name) : elo ? String(elo) : undefined;

    // game from a position of another game: starts from the FEN and already plays the agreed moves (for example, the
    // best move suggested by the analysis in place of the mistake)
    const pedido = position;
    position = undefined;
    $('jgPosicao').hidden = true;
    const chess = new Chess(pedido?.fen);
    const fenInicial = pedido ? chess.fen() : undefined;
    const lancesIniciais: PlayedMove[] = [];
    const ucisIniciais: string[] = [];
    for (const u of pedido?.initialMoves ?? []) {
      const m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      lancesIniciais.push({ san: m.san });
      ucisIniciais.push(m.from + m.to + (m.promotion ?? ''));
    }

    game = {
      chess,
      initialFen: fenInicial,
      myColor: minhaCor,
      timeControl: controle,
      clocks: { w: (controle?.baseSec ?? 0) * 1000, b: (controle?.baseSec ?? 0) * 1000 },
      marker: performance.now(),
      moves: lancesIniciais,
      ucis: ucisIniciais,
      engineName: aberto.name,
      family: aberto.family,
      elo: eloEngine,
      myName: config.myNames[0] ?? t('report.you'),
      start: new Date(),
      finished: false,
      analyze: $<HTMLInputElement>('jgAnalisar').checked,
      request: 0,
      cg: Chessground($('tabuleiroJogo'), {
        orientation: minhaCor,
        coordinates: true,
        animation: { enabled: true, duration: 160 },
        highlight: { lastMove: true, check: true },
        premovable: { enabled: false },
        draggable: { showGhost: true },
        movable: { free: false, showDests: config.showDestinations, events: { after: (de, para) => void onMove(de as Key, para as Key) } },
      }),
    };
    game.timer = setInterval(passTime, 100);
    draw();
    if (game.chess.turn() !== (minhaCor === 'white' ? 'w' : 'b')) void askEngineMove();
  } catch (e) {
    startError(t('ui.play.cannot_open', { reason: clear(e) }));
  } finally {
    botao.disabled = false;
    botao.textContent = t('ui.play.start');
  }
}

/* ---------- tela ---------- */

function destinations(x: Chess): Map<Key, Key[]> {
  const mapa = new Map<Key, Key[]>();
  for (const m of x.moves({ verbose: true })) {
    const lista = mapa.get(m.from as Key) ?? [];
    lista.push(m.to as Key);
    mapa.set(m.from as Key, lista);
  }
  return mapa;
}

const myTurn = (j: Jogo): boolean => j.chess.turn() === (j.myColor === 'white' ? 'w' : 'b');

function playerRow(id: string, j: Jogo, minha: boolean): void {
  const cor: Cor = minha ? j.myColor : j.myColor === 'white' ? 'black' : 'white';
  const el = $(id);
  el.querySelector<HTMLElement>('.peca')!.className = `peca ${cor === 'white' ? 'b' : 'p'}`;
  el.querySelector<HTMLElement>('.nome')!.textContent = minha ? j.myName : j.engineName;
  // Maia's level is already in the name ("Maia 1100"); only show the Elo when it adds something
  const elo = minha || !j.elo || j.engineName.includes(j.elo) ? '' : j.elo;
  el.querySelector<HTMLElement>('.elo')!.textContent = elo;
  const rel = el.querySelector<HTMLElement>('.relogio')!;
  const ms = cor === 'white' ? j.clocks.w : j.clocks.b;
  rel.textContent = j.timeControl ? formatClock(ms) : '';
  rel.classList.toggle('baixo', Boolean(j.timeControl) && ms < 20_000);
  const vez = !j.finished && j.chess.turn() === (cor === 'white' ? 'w' : 'b');
  el.classList.toggle('vez', vez);
}

function drawMoves(j: Jogo): void {
  const box = $('lancesJogo');
  box.replaceChildren();
  // follows the starting position: it may start with Black and at any move number
  const campos = (j.initialFen ?? '').split(' ');
  const brancasComecam = campos[1] !== 'b';
  const primeiro = j.initialFen ? Number(campos[5]) || 1 : 1;
  j.moves.forEach((l, i) => {
    const brancas = (i % 2 === 0) === brancasComecam;
    const num = primeiro + Math.floor((i + (brancasComecam ? 0 : 1)) / 2);
    if (brancas) box.append(makeElement('span', 'num', `${num}.`));
    else if (i === 0) box.append(makeElement('span', 'num', `${num}.`), makeElement('span'));
    box.append(makeElement('button', i === j.moves.length - 1 ? 'atual' : undefined, showMoves(l.san)));
  });
  box.scrollTop = box.scrollHeight;
}

function draw(): void {
  const j = game;
  if (!j) return;
  const ultimo = j.ucis[j.ucis.length - 1];
  const minhaVez = myTurn(j) && !j.finished;
  j.cg.set({
    fen: j.chess.fen(),
    turnColor: j.chess.turn() === 'w' ? 'white' : 'black',
    check: j.chess.isCheck(),
    lastMove: ultimo ? [ultimo.slice(0, 2) as Key, ultimo.slice(2, 4) as Key] : undefined,
    movable: { color: minhaVez ? j.myColor : undefined, dests: minhaVez ? destinations(j.chess) : new Map() },
  });
  playerRow('jogoBase', j, true);
  playerRow('jogoTopo', j, false);
  const material = materialFromFen(j.chess.fen());
  showMaterial($('jogoBase'), material, j.myColor === 'white' ? 'white' : 'black');
  showMaterial($('jogoTopo'), material, j.myColor === 'white' ? 'black' : 'white');
  drawMoves(j);
  if (!j.finished) $('jogoStatus').textContent = minhaVez ? t('ui.play.your_turn') : t('ui.play.thinking', { name: j.engineName });
}

/* ---------- clock ---------- */

function passTime(): void {
  const j = game;
  if (!j || j.finished || !j.timeControl) return;
  const agora = performance.now();
  const lado = j.chess.turn();
  j.clocks[lado] -= agora - j.marker;
  j.marker = agora;
  playerRow('jogoBase', j, true);
  playerRow('jogoTopo', j, false);
  if (j.clocks[lado] <= 0) {
    j.clocks[lado] = 0;
    void finish(endBy(lado === 'w' ? '0-1' : '1-0', 'time'));
  }
}

/* ---------- lances ---------- */

function choosePromotion(): Promise<string> {
  const dlg = $<HTMLDialogElement>('dlgPromocao');
  return new Promise((ok) => {
    dlg.returnValue = '';
    dlg.addEventListener('close', () => ok(dlg.returnValue || 'q'), { once: true });
    dlg.showModal();
  });
}

async function onMove(de: Key, para: Key): Promise<void> {
  const j = game;
  if (!j || j.finished || !myTurn(j)) return;
  const promove = j.chess.moves({ verbose: true }).some((m) => m.from === de && m.to === para && m.promotion);
  const peca = promove ? await choosePromotion() : undefined;
  applyMove(de, para, peca);
}

function applyMove(de: string, para: string, promocao?: string): void {
  const j = game;
  if (!j || j.finished) return;
  passTime(); // charges the time spent so far
  if (j.finished) return; // a bandeira caiu neste instante
  let lance;
  try {
    lance = j.chess.move({ from: de, to: para, promotion: promocao });
  } catch {
    draw(); // invalid move: gives the piece back
    return;
  }
  if (j.timeControl) j.clocks[lance.color] += j.timeControl.incrementSec * 1000;
  j.moves.push({ san: lance.san, clockMs: j.timeControl ? Math.round(j.clocks[lance.color]) : undefined });
  j.ucis.push(lance.from + lance.to + (lance.promotion ?? ''));
  j.marker = performance.now();
  j.request++; // any engine reply that was on its way becomes obsolete

  const fim = gameEnd(j.chess);
  draw();
  if (fim) void finish(fim);
  else if (!myTurn(j)) void askEngineMove();
}

async function askEngineMove(): Promise<void> {
  const j = game;
  if (!j || j.finished) return;
  const num = ++j.request;
  $('jgTentar').hidden = true;
  const inicio = performance.now();
  try {
    const r = await window.api.game.lanceDoMotor({ moves: [...j.ucis], initialFen: j.initialFen });
    const gasto = performance.now() - inicio;
    if (gasto < MIN_WAIT_MS) await sleep(MIN_WAIT_MS - gasto);
    if (game !== j || j.finished || j.request !== num) return; // resigned, ran out of time or started over
    applyMove(r.uci.slice(0, 2), r.uci.slice(2, 4), r.uci[4]);
  } catch (e) {
    if (game !== j || j.finished) return;
    $('jogoStatus').textContent = t('ui.play.engine_error', { reason: clear(e) });
    $('jgTentar').hidden = false;
  }
}

/* ---------- end of the game ---------- */

function resultText(j: Jogo, fim: GameEnd): string {
  const reason = t(`ui.play.end.${fim.reason}` as TextKey);
  if (fim.result === '1/2-1/2') return t('ui.play.result.draw', { reason });
  const venci = (fim.result === '1-0') === (j.myColor === 'white');
  return t(venci ? 'ui.play.result.won' : 'ui.play.result.lost', { reason });
}

async function finish(fim: GameEnd): Promise<void> {
  const j = game;
  if (!j || j.finished) return;
  j.finished = true;
  j.request++;
  if (j.timer) clearInterval(j.timer);
  draw();
  $('jogoAcoes').hidden = true;
  $('jgTentar').hidden = true;
  $('jogoStatus').textContent = t('ui.play.over');
  const box = $('jogoFim');
  box.hidden = false;
  box.classList.remove('critico');
  const resultado = resultText(j, fim);
  $('jogoFimTexto').textContent = t('ui.play.saving', { result: resultado });
  $<HTMLButtonElement>('jgVer').disabled = true;

  const motor = pgnName(j.engineName, j.family);
  const euBrancas = j.myColor === 'white';
  const pgn = buildPgn({
    initialFen: j.initialFen,
    white: euBrancas ? j.myName : motor,
    black: euBrancas ? motor : j.myName,
    whiteElo: euBrancas ? undefined : j.elo,
    blackElo: euBrancas ? j.elo : undefined,
    date: j.start,
    timeControl: j.timeControl,
    moves: j.moves,
    result: fim.result,
    ending: fim.ending,
  });
  try {
    const { id } = await window.api.game.save({ pgn, analyze: j.analyze });
    lastId = id;
    $('jogoFimTexto').textContent = t(j.analyze ? 'ui.play.saved_analyzing' : 'ui.play.saved', { result: resultado });
    $<HTMLButtonElement>('jgVer').disabled = false;
    await refreshGames();
  } catch (e) {
    box.classList.add('critico');
    $('jogoFimTexto').textContent = t('ui.play.save_failed', { result: resultado, reason: clear(e) });
  }
  await window.api.game.finish().catch(() => undefined); // releases the engine's process
}

/* ---------- initialization ---------- */

export function initPlay(aoVerPartida: (id: string) => void): void {
  onView = aoVerPartida;
  $('jgMotor').addEventListener('change', () => {
    showElo();
    savePreferences();
  });
  for (const id of ['jgCor', 'jgTempo', 'jgElo', 'jgAnalisar']) $(id).addEventListener('change', savePreferences);
  $('jgComecar').addEventListener('click', () => void start());
  $('jgTentar').addEventListener('click', () => void askEngineMove());

  $('jgDesistir').addEventListener('click', () => {
    const j = game;
    if (!j || j.finished || !window.confirm(t('ui.play.confirm_resign'))) return;
    void finish(endBy(j.myColor === 'white' ? '0-1' : '1-0', 'resignation'));
  });
  $('jgAbandonar').addEventListener('click', () => {
    if (!game || game.finished) return;
    if (!window.confirm(t('ui.play.confirm_abandon'))) return;
    game.finished = true;
    void window.api.game.finish().catch(() => undefined);
    backToSettings();
  });
  $('jgNova').addEventListener('click', backToSettings);
  $('jgPosicaoLimpar').addEventListener('click', () => {
    position = undefined;
    $('jgPosicao').hidden = true;
  });
  $('jgVer').addEventListener('click', () => {
    if (lastId) onView(lastId);
  });
  // the text of a game in progress is redone on the spot; the result already shown stays until the next game
  onLanguageChange(() => {
    if (game && !game.finished) draw();
    // with no game started, the initial notice (which was only translated the first time) follows the language
    if (!game) $('jogoStatus').textContent = t('ui.play.status');
  });
}
