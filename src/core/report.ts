import { evaluationForSide, classify, CEILING } from './evaluation';
import { classifyMistake, type MistakeType } from './mistakes';
import { positionChange, howMuchWorse } from './questions';
import type { Evaluation, GameDetail, MoveDetail } from './gameDetail';
import { msg, type TextKey, type Param, type Msg } from './i18n';

/**
 * Summary of an analyzed game (the "general comment"). Rules taken from the Lucas Chess report:
 * - average loss per move, capped at 1000 cp per move;
 * - critical moments: your 2 worst moves with a loss >= 100 cp in positions that were not yet lost (evaluation better
 * than -600); from the opponent, the worst with a loss >= 150 cp;
 * - a missed mate and an advantage (+3 or more) that did not become a win. It only uses the app's own analysis
 * (fonteAvaliacao === 'analise').
 */

export type Side = 'white' | 'black';
export type SideResult = 'win' | 'loss' | 'draw' | 'unknown';

export interface CriticalMove {
  /**
   * what the player did not see: an undefended piece, an allowed tactic, a suffered mate or a positional worsening
   */
  mistakeType?: MistakeType;
  ply: number;
  /** "12." for White's move, "12..." for Black's */
  number: string;
  san: string;
  loss: number;
  best?: string;
  evalBefore?: Evaluation;
  evalAfter?: Evaluation;
  spentMs?: number;
}

export interface MissedMate {
  ply: number;
  number: string;
  san: string;
  mateIn: number;
  best?: string;
}

/** The opponent went wrong and the next move did not take advantage of it. */
export interface WastedChance {
  /** my move that let the chance go */
  ply: number;
  number: string;
  san: string;
  /** the opponent's mistake that gave the chance ("12.Qxd5") */
  given: string;
  best?: string;
  /** the evaluation after the opponent's mistake (what I had) and after my move (what was left) */
  evalBefore?: Evaluation;
  evalAfter?: Evaluation;
}

export interface PhaseLoss {
  name: string;
  moves: number;
  avgLoss: number | null;
}

export interface SideSummary {
  side: Side;
  name: string;
  moves: number;
  avgLoss: number | null;
  /** estimated accuracy (0 to 100), by the same curve Lichess uses */
  accuracy: number | null;
  /** moves that were among the engine's N best options */
  topN: { hits: number; total: number };
  inaccuracies: number;
  errors: number;
  blunders: number;
  phases: PhaseLoss[];
  criticalMoves: CriticalMove[];
  missedMates: MissedMate[];
  /** how many clear mistakes the opponent made while this side was not lost, and the ones the next move wasted */
  chancesGiven: number;
  wastedChances: WastedChance[];
  /** the chances this side did take (my move, the one right after the opponent's mistake) */
  takenChances: { ply: number; number: string; san: string }[];
  /** best evaluation reached, from this side's point of view (from -1000 to +1000, mate = 1000) */
  peak: number | null;
  peakPly: number | null;
  /** number of the move (as in the PGN) at which the best evaluation was reached */
  peakMoveNumber: number | null;
  unconvertedAdvantage: boolean;
  result: SideResult;
  /** average time per move in ms, when the PGN carries the clock */
  avgTimeMs: number | null;
  /**
   * moves with a known time: how many were fast (under 4 s), how many were serious mistakes and how many of those
   * serious ones were fast
   */
  pace: { measured: number; fast: number; blunders: number; fastBlunders: number; bands: PaceBands };
}

/**
 * Bands of time spent per move: under 2 s, 2-4 s, 4-10 s, 10-30 s and 30 s or more. For each band: how many moves,
 * how many serious mistakes and how much was lost (cp, with the usual cap).
 */
export const TIME_BANDS_MS = [2000, 4000, 10000, 30000] as const;
export const NUM_BANDS = TIME_BANDS_MS.length + 1;
export interface PaceBands {
  moves: number[];
  blunders: number[];
  loss: number[];
}
export const timeBand = (ms: number): number => {
  const i = TIME_BANDS_MS.findIndex((limite) => ms < limite);
  return i < 0 ? TIME_BANDS_MS.length : i;
};
export const emptyBands = (): PaceBands => ({ moves: Array<number>(NUM_BANDS).fill(0), blunders: Array<number>(NUM_BANDS).fill(0), loss: Array<number>(NUM_BANDS).fill(0) });

/**
 * The opening is fast by nature (known moves) and is almost never a serious mistake: the pace only counts after it.
 */
export const FIRST_MOVES_NO_PACE = 10;

/** A move played in less than this is "fast" (the person did not even have time to look at the whole board). */
export const FAST_MOVE_MS = 4000;

export interface FullSummary {
  /** the side that is the user's (by the names in Settings), or null if no name matches */
  me: Side | null;
  white: SideSummary;
  black: SideSummary;
  /** where the evaluations come from: the app's analysis (full) or the PGN's [%eval] (basic) */
  source: 'analise' | 'pgn';
  /** how many best options enter the "top-N" (limited by the lines the analysis stored) */
  topN: number;
  /** the top-N only exists with the app's analysis (the PGN does not say which were the best options) */
  topNDisponivel: boolean;
  /** the general comment: paragraphs, each with sentences not yet translated (the UI joins them with `dizer`) */
  text: Msg[][];
}

/**
 * Basic summary: the PGN only brings the evaluation after each move ([%eval]), without the engine's best move. A
 * move's loss is the drop in the mover's evaluation relative to the evaluation after the previous move. There is no
 * top-N or "the best was...", but it gives the average loss, the accuracy, the phases, the critical moments and the
 * missed mate.
 */
export function withPgnLosses(d: GameDetail): GameDetail {
  const lances = d.moves.map((l, i) => {
    const antes = i > 0 ? d.moves[i - 1]!.evaluation : undefined;
    const depois = l.evaluation;
    if (!antes || !depois) return l; // without both sides of the calculation, the move stays out of the averages
    const sinal = l.side === 'white' ? 1 : -1;
    const perda = Math.min(CEILING, Math.max(0, sidePoints(antes, l.side) - sidePoints(depois, l.side)));
    const mateAntes = antes.mate !== undefined && antes.mate * sinal > 0 ? Math.abs(antes.mate) : undefined;
    const aindaMata = depois.end === 'mate' ? depois.mate! * sinal > 0 : depois.mate !== undefined && depois.mate * sinal > 0;
    return { ...l, evalBefore: antes, loss: perda, missedMate: mateAntes !== undefined && !aindaMata ? mateAntes : undefined };
  });
  return { ...d, moves: lances };
}

const PHASES: { name: string; from: number; until: number }[] = [
  { name: '1–10', from: 1, until: 10 },
  { name: '11–20', from: 11, until: 20 },
  { name: '21–30', from: 21, until: 30 },
  { name: '31+', from: 31, until: Infinity },
];

const CRITICAL_LIMIT = 100;
const CRITICAL_LIMIT_OPPONENT = 150;
const ALREADY_LOST = -600;
const ADVANTAGE = 300;

const average = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Score of an evaluation (White's) from a side's point of view, from -CAP to +CAP. */
export function sidePoints(a: Evaluation | undefined, lado: Side): number {
  if (!a || a.end === 'stalemate') return 0;
  const sinal = lado === 'white' ? 1 : -1;
  if (a.mate !== undefined) return a.mate * sinal > 0 ? CEILING : -CEILING;
  return Math.max(-CEILING, Math.min(CEILING, sinal * (a.cp ?? 0)));
}

/** Win chance (0 to 100) by the Lichess curve; mate counts 100 or 0. */
function winChance(a: Evaluation | undefined, lado: Side): number {
  if (!a) return 50;
  const sinal = lado === 'white' ? 1 : -1;
  if (a.mate !== undefined) return a.mate * sinal > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * sinal * (a.cp ?? 0))) - 1);
}

export function moveAccuracy(l: MoveDetail, lado: Side): number {
  if ((l.loss ?? 0) === 0) return 100; // played the engine's best move
  const queda = Math.max(0, winChance(l.evalBefore, lado) - winChance(l.evaluation, lado));
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * queda) - 3.1669));
}

/** A move's evaluation stored in `Critico` is from White's side; here it becomes that of whoever moved. */
export const moverEvaluation = (a: Evaluation | undefined, lado: Side): Evaluation | undefined =>
  a ? evaluationForSide(a, lado === 'white') : undefined;

/**
 * "Normal" says nothing; the most common English terms from Lichess/Chess.com have a translation, the rest stays as
 * it came.
 */
function readableEnding(t: string | undefined): Param | undefined {
  if (!t || /^(normal|unterminated|-)$/i.test(t.trim())) return undefined;
  const baixo = t.trim().toLowerCase();
  if (baixo === 'time forfeit') return msg('term.time_forfeit');
  if (baixo === 'abandoned') return msg('term.abandoned');
  if (baixo === 'rules infraction') return msg('term.rules_infraction');
  // the values the app itself writes when a game against the engine ends
  const proprios: Record<string, TextKey> = {
    checkmate: 'term.checkmate',
    stalemate: 'term.stalemate',
    'insufficient material': 'term.insufficient',
    'threefold repetition': 'term.repetition',
    'fifty-move rule': 'term.fifty',
    resignation: 'term.resignation',
  };
  const chave = proprios[baixo];
  if (chave) return msg(chave);
  return baixo;
}

/** An evaluation to show in a sentence: "+1.3" (or "+1,3"), "+#3" or "checkmate"; the number follows the language. */
export const evalText = (a?: Evaluation): Param => {
  if (!a) return '';
  if (a.end === 'mate') return msg('eval.checkmate');
  if (a.mate !== undefined) return `${a.mate < 0 ? '−' : '+'}#${Math.abs(a.mate)}`;
  const cp = a.cp ?? 0;
  return msg('eval.cp', { sign: cp < 0 ? '−' : '+', v: Math.abs(cp) / 100 });
};

function sideResult(resultado: string | undefined, lado: Side): SideResult {
  if (resultado === '1/2-1/2') return 'draw';
  if (resultado === '1-0') return lado === 'white' ? 'win' : 'loss';
  if (resultado === '0-1') return lado === 'black' ? 'win' : 'loss';
  return 'unknown';
}

function summarizeSide(
  d: GameDetail,
  lado: Side,
  nome: string,
  topN: number,
  criticoMin: number,
  criticoMax: number,
): SideSummary {
  const meus = d.moves.filter((l) => l.side === lado);
  // moves with no computed loss (the 1st move of a game with only the PGN's [%eval]) stay out of the averages
  const medidos = meus.filter((l) => l.loss !== undefined);
  const numeroDe = (l: MoveDetail) => `${l.number}${l.side === 'white' ? '.' : '...'}`;
  const perdas = medidos.map((l) => Math.min(CEILING, l.loss ?? 0));

  const fases = PHASES.map((f) => {
    const doLance = medidos.filter((l) => l.number >= f.from && l.number <= f.until);
    const m = average(doLance.map((l) => Math.min(CEILING, l.loss ?? 0)));
    return { name: f.name, moves: doLance.length, avgLoss: m === null ? null : Math.round(m) };
  });

  const criticos: CriticalMove[] = meus
    .filter((l) => (l.loss ?? 0) >= CRITICAL_LIMIT && (l.loss ?? 0) >= criticoMin && sidePoints(l.evalBefore, lado) > ALREADY_LOST)
    .sort((a, b) => (b.loss ?? 0) - (a.loss ?? 0))
    .slice(0, criticoMax)
    .map((l) => {
      const sinal = lado === 'white' ? 1 : -1;
      const mate = l.evaluation?.mate;
      return {
        ply: l.ply,
        number: numeroDe(l),
        san: l.san,
        loss: l.loss ?? 0,
        best: l.best,
        evalBefore: l.evalBefore,
        evalAfter: l.evaluation,
        spentMs: l.spentMs,
        mistakeType: classifyMistake({
          fenBefore: l.ply === 1 ? d.initialFen : d.moves[l.ply - 2]!.fen,
          played: l.uci,
          // with the app's analysis, the engine's best reply; without it, the one the opponent actually played
          answer: l.refutationUci ?? d.moves[l.ply]?.uci,
          number: l.number,
          mateAgainst: mate !== undefined && l.evaluation?.end === undefined && mate * sinal < 0 ? Math.abs(mate) : undefined,
        }),
      };
    });

  const matesDeixados: MissedMate[] = meus
    .filter((l) => l.missedMate !== undefined)
    .map((l) => ({ ply: l.ply, number: numeroDe(l), san: l.san, mateIn: l.missedMate!, best: l.best }));

  // a chance: the other side's clear mistake, in a position where I was not lost; wasted when my reply is itself a clear
  // mistake (or lets a mate go), so what they gave went back
  let oportunidades = 0;
  const desperdicadas: WastedChance[] = [];
  const aproveitadas: { ply: number; number: string; san: string }[] = [];
  for (let i = 0; i + 1 < d.moves.length; i++) {
    const dele = d.moves[i]!;
    const meu = d.moves[i + 1]!;
    if (dele.side === lado || meu.side !== lado) continue;
    if ((dele.loss ?? 0) < CRITICAL_LIMIT || sidePoints(dele.evaluation, lado) <= ALREADY_LOST || meu.loss === undefined) continue;
    oportunidades++;
    if (meu.loss < CRITICAL_LIMIT && meu.missedMate === undefined) {
      aproveitadas.push({ ply: meu.ply, number: numeroDe(meu), san: meu.san });
      continue;
    }
    desperdicadas.push({
      ply: meu.ply,
      number: numeroDe(meu),
      san: meu.san,
      given: `${numeroDe(dele)}${dele.san}`,
      best: meu.best,
      evalBefore: meu.evalBefore,
      evalAfter: meu.evaluation,
    });
  }

  let pico: number | null = null;
  let picoPly: number | null = null;
  let picoNumero: number | null = null;
  for (const l of d.moves) {
    const p = sidePoints(l.evaluation, lado);
    if (pico === null || p > pico) {
      pico = p;
      picoPly = l.ply;
      picoNumero = l.number;
    }
  }

  const resultado = sideResult(d.headers['Result'], lado);
  const tempos = meus.map((l) => l.spentMs).filter((x): x is number => x !== undefined);
  const comTempo = medidos.filter((l) => l.spentMs !== undefined && l.number > FIRST_MOVES_NO_PACE);
  const rapido = (l: MoveDetail) => (l.spentMs ?? Infinity) < FAST_MOVE_MS;
  const grave = (l: MoveDetail) => (l.loss ?? 0) >= 300;
  const faixas = emptyBands();
  for (const l of comTempo) {
    const f = timeBand(l.spentMs!);
    faixas.moves[f] = (faixas.moves[f] ?? 0) + 1;
    if (grave(l)) faixas.blunders[f] = (faixas.blunders[f] ?? 0) + 1;
    faixas.loss[f] = (faixas.loss[f] ?? 0) + Math.min(CEILING, l.loss ?? 0);
  }
  const precisoes = medidos.map((l) => moveAccuracy(l, lado));
  const m = average(perdas);
  const p = average(precisoes);

  return {
    side: lado,
    name: nome,
    moves: meus.length,
    avgLoss: m === null ? null : Math.round(m),
    accuracy: p,
    topN: { hits: meus.filter((l) => l.rank !== undefined && l.rank <= topN).length, total: meus.length },
    // counting by the computed loss (and not by the PGN's symbols, which each program decides in its own way)
    inaccuracies: medidos.filter((l) => classify(l.loss ?? 0) === 6).length,
    errors: medidos.filter((l) => classify(l.loss ?? 0) === 2).length,
    blunders: medidos.filter((l) => classify(l.loss ?? 0) === 4).length,
    phases: fases,
    criticalMoves: criticos,
    missedMates: matesDeixados,
    chancesGiven: oportunidades,
    wastedChances: desperdicadas,
    takenChances: aproveitadas,
    peak: pico,
    peakPly: picoPly,
    peakMoveNumber: picoNumero,
    unconvertedAdvantage: pico !== null && pico >= ADVANTAGE && resultado !== 'win' && resultado !== 'unknown',
    result: resultado,
    avgTimeMs: tempos.length ? Math.round(average(tempos)!) : null,
    pace: {
      measured: comTempo.length,
      fast: comTempo.filter(rapido).length,
      blunders: comTempo.filter(grave).length,
      fastBlunders: comTempo.filter((l) => grave(l) && rapido(l)).length,
      bands: faixas,
    },
  };
}

function peakSentence(l: SideSummary): Msg | undefined {
  if (l.peak === null || l.peakMoveNumber === null || l.peak < ADVANTAGE) return undefined;
  const valor: Param = l.peak >= CEILING ? msg('eval.mate_word') : msg('eval.plus', { v: Math.abs(l.peak) / 100 });
  const id = !l.unconvertedAdvantage ? 'report.peak_kept' : l.result === 'draw' ? 'report.peak_lost_draw' : 'report.peak_lost_loss';
  return msg(id, { value: valor, n: l.peakMoveNumber });
}

/**
 * Builds the sentences of the general comment, still without a language (the UI translates). It speaks to the user
 * ("you") when it is known which side is theirs. Each paragraph is a list of sentences the UI joins with a space.
 */
function writeText(
  d: GameDetail,
  eu: Side | null,
  b: SideSummary,
  p: SideSummary,
  topN: number,
  topNDisponivel: boolean,
): Msg[][] {
  const paragrafos: Msg[][] = [];
  const termino = readableEnding(d.headers['Termination']);
  const res = d.headers['Result'];
  const a = eu === 'white' ? b : eu === 'black' ? p : null;
  const o = eu === 'white' ? p : eu === 'black' ? b : null;
  const lado = (l: Side): Msg => msg(l === 'white' ? 'side.white' : 'side.black');
  const voce = msg('report.you');

  if (a && o) {
    const id =
      a.result === 'win' ? 'report.played.win' : a.result === 'loss' ? 'report.played.loss' : a.result === 'draw' ? 'report.played.draw' : 'report.played.none';
    paragrafos.push([msg(id, { side: lado(a.side), opp: o.name, term: termino ? msg('report.term_paren', { text: termino }) : '' })]);
  } else {
    paragrafos.push([
      msg('report.neutral', { white: b.name, black: p.name, result: res ?? '*', term: termino ? msg('report.term_comma', { text: termino }) : '' }),
    ]);
  }

  const lados: [{ s: SideSummary; who: Param }, { s: SideSummary; who: Param }] =
    a && o ? [{ s: a, who: voce }, { s: o, who: o.name }] : [{ s: b, who: b.name }, { s: p, who: p.name }];
  const [x, y] = lados;
  if (x.s.avgLoss !== null && y.s.avgLoss !== null) {
    const par: Msg[] = [msg('report.avg_loss', { a: x.s.avgLoss, qa: x.who, b: y.s.avgLoss, qb: y.who })];
    if (x.s.accuracy !== null && y.s.accuracy !== null) par.push(msg('report.accuracy', { pa: x.s.accuracy, pb: y.s.accuracy }));
    paragrafos.push(par);
  }
  if (a && a.moves > 0 && topNDisponivel) {
    const pct = Math.round((a.topN.hits / a.moves) * 100);
    paragrafos.push([msg(topN === 1 ? 'report.topn_best' : 'report.topn_n', { hits: a.topN.hits, total: a.moves, pct, n: topN })]);
  }

  const dono = a ?? null;
  const critico = dono?.criticalMoves[0];
  if (dono && critico) {
    const par: Msg[] = [
      msg('report.critical', {
        move: `${critico.number}${critico.san}`,
        change: positionChange(
          moverEvaluation(critico.evalBefore, dono.side),
          moverEvaluation(critico.evalAfter, dono.side),
          Math.abs(critico.loss),
        ),
      }),
    ];
    if (critico.best) par.push(msg('report.critical_best', { best: critico.best }));
    if (critico.spentMs !== undefined) {
      const s = Math.round(critico.spentMs / 1000);
      par.push(msg(critico.spentMs < 5000 && critico.loss >= 300 ? 'report.critical_time_rushed' : 'report.critical_time', { s }));
    }
    paragrafos.push(par);
  } else if (dono && dono.moves > 0) {
    paragrafos.push([msg('report.no_big_mistake')]);
  }
  const critOp = o?.criticalMoves[0];
  if (o && critOp) {
    const move = `${critOp.number}${critOp.san}`;
    const amount = howMuchWorse(Math.abs(critOp.loss));
    paragrafos.push([
      critOp.best
        ? msg('report.opp_mistake_best', { opp: o.name, move, amount, best: critOp.best })
        : msg('report.opp_mistake', { opp: o.name, move, amount }),
    ]);
  }

  const donos: [Param | undefined, SideSummary | null][] = [[a ? voce : undefined, a], [o?.name, o]];
  for (const [quem, s] of donos) {
    if (!s || quem === undefined) continue;
    for (const m of s.missedMates.slice(0, 2)) {
      const base = { who: quem, n: m.mateIn, move: `${m.number}${m.san}` };
      paragrafos.push([m.best ? msg('report.missed_mate_best', { ...base, best: m.best }) : msg('report.missed_mate', base)]);
    }
  }

  const pico = a ? peakSentence(a) : undefined;
  if (a && pico) paragrafos.push([pico]);

  if (a && a.avgLoss !== null) {
    const pior = a.phases.filter((f) => f.moves >= 3 && f.avgLoss !== null).sort((u, v) => (v.avgLoss ?? 0) - (u.avgLoss ?? 0))[0];
    if (pior && (pior.avgLoss ?? 0) >= Math.max(60, a.avgLoss * 1.3)) {
      paragrafos.push([msg('report.weakest_phase', { phase: pior.name, loss: pior.avgLoss ?? 0 })]);
    }
  }
  if (!eu) paragrafos.push([msg('report.hint_names')]);
  return paragrafos;
}
export function summarizeGame(
  d: GameDetail,
  nomes: { white: string; black: string },
  meusNomes: string[],
): FullSummary | null {
  if (d.evaluationSource === 'nenhuma' || d.moves.length === 0) return null;
  const fonte = d.evaluationSource;
  if (fonte === 'pgn') d = withPgnLosses(d);
  const topNDisponivel = fonte === 'analise';
  const topN = Math.max(1, Math.min(3, d.analysis?.multipv ?? 1));
  const meu = (n: string) => meusNomes.some((m) => m.trim().toLowerCase() === n.trim().toLowerCase());
  const eu: Side | null = meu(nomes.white) && !meu(nomes.black) ? 'white' : meu(nomes.black) && !meu(nomes.white) ? 'black' : null;

  // whoever is "me" shows the 2 worst moves; the opponent only the worst, and only if it is over 1.5 pawns
  const limites = (lado: Side): [number, number] => (eu === null || eu === lado ? [CRITICAL_LIMIT, 2] : [CRITICAL_LIMIT_OPPONENT, 1]);
  const [minB, maxB] = limites('white');
  const [minP, maxP] = limites('black');
  const brancas = summarizeSide(d, 'white', nomes.white, topN, minB, maxB);
  const pretas = summarizeSide(d, 'black', nomes.black, topN, minP, maxP);
  return { me: eu, white: brancas, black: pretas, source: fonte, topN, topNDisponivel, text: writeText(d, eu, brancas, pretas, topN, topNDisponivel) };
}
