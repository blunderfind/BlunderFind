import { Chess } from './chess';
import { evaluationForSide } from './evaluation';
import type { Evaluation, GameDetail, MoveDetail } from './gameDetail';
import { resignationOf, UNLIKELY_RESIGN_LIMIT, LOST_LIMIT } from './resignation';
import { classifyMistake } from './mistakes';
import { captureTraps, quietThreat } from './threat';
import { moveIdeas, type PieceAt } from './moveIdeas';
import { msg, type Msg } from './i18n';

/**
 * The questions a chess player asks facing a serious mistake ("was it really a mistake?", "what should I have
 * played?", "why not this move?"), answered only with what the engine has already computed and with the rules of
 * chess: no made-up text. The same position always gives the same answer. The evaluations become words ("you were
 * better", "losing"), because beginners do not read "−0.4" or "−#1".
 */

export interface Question {
  id: 'cost' | 'should' | 'why_not' | 'why_best' | 'threat' | 'resign';
  question: Msg;
  answer: Msg[];
}

/** Minimum loss (in centipawns) for a move to deserve questions: a mistake of 1 pawn or more, or a missed mate. */
const MIN_LOSS = 100;
/** In a game with no clear mistake, a move that lost at least this much (an inaccuracy) also gets the questions. */
const MIN_LOSS_CLEAN_GAME = 40;
/** An alternative is only "also good" if it is within this distance (in centipawns) of the best move. */
const ALTERNATIVE_MARGIN = 50;

/**
 * Does the move have the app's analysis and was it a clear mistake? (without analysis there is nothing to answer
 * with)
 */
export const deservesQuestions = (l?: MoveDetail): boolean =>
  Boolean(l && l.evalBefore && l.evaluation && ((l.loss ?? 0) >= MIN_LOSS || l.missedMate !== undefined));

/** Does the game have no clear mistake (by either side)? Then its inaccuracies are what is left to explain. */
export const cleanGame = (d: GameDetail): boolean => !d.moves.some((l) => deservesQuestions(l));

/** An inaccuracy (not a clear mistake) of a game that has no clear mistake: it deserves the questions too. */
const deservesInaccuracyQuestions = (d: GameDetail, l: MoveDetail): boolean =>
  Boolean(l.evalBefore && l.evaluation && (l.loss ?? 0) >= MIN_LOSS_CLEAN_GAME && cleanGame(d));

/** How the position is for whoever moved, in words. `a` is already from that person's point of view. */
export function positionState(a: Evaluation): Msg {
  if (a.end === 'mate') return msg('ans.state_winning');
  if (a.end === 'stalemate') return msg('ans.state_equal');
  if (a.mate !== undefined) return a.mate > 0 ? msg('ans.state_mate_for', { n: a.mate }) : msg('ans.state_mate_against', { n: Math.abs(a.mate) });
  const cp = a.cp ?? 0;
  if (cp >= 300) return msg('ans.state_winning');
  if (cp >= 100) return msg('ans.state_better');
  if (cp >= 30) return msg('ans.state_slightly_better');
  if (cp > -30) return msg('ans.state_equal');
  if (cp > -100) return msg('ans.state_slightly_worse');
  if (cp > -300) return msg('ans.state_worse');
  return msg('ans.state_losing');
}

/**
 * How much the position worsened on a move, in words: "a little" (less than 1 pawn), "quite a lot" (up to 3) or "a
 * lot".
 */
export const howMuchWorse = (perdaCp: number): Msg =>
  msg(perdaCp < 100 ? 'state.amount_little' : perdaCp < 300 ? 'state.amount_lot' : 'state.amount_much');

/**
 * What a bad move did to the position, in words: "you were better and ended up on equal terms". When the band did not
 * change (for example, still winning), it says how much the position worsened. Both evaluations are already from the
 * point of view of whoever moved; without them, only how much it worsened.
 */
export function positionChange(antes: Evaluation | undefined, depois: Evaluation | undefined, perdaCp: number): Msg {
  const amount = howMuchWorse(perdaCp);
  if (!antes || !depois) return msg('state.amount_only', { amount });
  const de = positionState(antes);
  const para = positionState(depois);
  return de.id === para.id ? msg('state.keep', { amount, to: para }) : msg('state.change', { from: de, to: para });
}

/** "on equal terms → losing": the change of band in one short line. */
export const stateArrow = (antes: Evaluation | undefined, depois: Evaluation | undefined): Msg =>
  msg('state.arrow', { from: antes ? positionState(antes) : '', to: depois ? positionState(depois) : '' });

function playGame(fen: string, uci: string): { san: string; capture?: { piece: string; square: string }; check: boolean } | undefined {
  try {
    const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { san: m.san, capture: m.captured ? { piece: m.captured, square: m.to } : undefined, check: /[+#]/.test(m.san) };
  } catch {
    return undefined;
  }
}

/** "o cavalo em f6 e a torre em a8": the list goes in one parameter, translated by `ans.pieces`. */
const pieceList = (pieces: PieceAt[]): Msg => msg('ans.pieces', Object.fromEntries(pieces.flatMap((p, i) => [[`p${i + 1}`, p.piece], [`s${i + 1}`, p.square]])));

/** What the engine's move does, one sentence for each thing the rules of chess show (none for a quiet move). */
function ideaSentences(fen: string, uci: string, best: string): Msg[] {
  const ideas = moveIdeas(fen, uci);
  if (!ideas) return [];
  const sentences: Msg[] = [];
  if (ideas.motif && ideas.motifPieces.length > 0) sentences.push(msg(`ans.idea_${ideas.motif.motif}`, { best, list: pieceList(ideas.motifPieces) }));
  if (ideas.threatens.length > 0) sentences.push(msg('ans.idea_threatens', { best, list: pieceList(ideas.threatens) }));
  if (ideas.rescues) sentences.push(msg('ans.idea_rescues', { best, list: pieceList([ideas.rescues]) }));
  if (ideas.saves.length > 0) sentences.push(msg('ans.idea_saves', { best, list: pieceList(ideas.saves) }));
  if (ideas.protects.length > 0) sentences.push(msg('ans.idea_protects', { best, list: pieceList(ideas.protects) }));
  return sentences;
}

/**
 * "Was it necessary to resign?", only on the last position of a game that ended by resignation: what the engine still saw
 * for whoever gave up, in words. It never says what would have happened afterwards.
 */
function resignationQuestion(d: GameDetail): Question | undefined {
  const des = resignationOf(d);
  const lance = d.moves[d.moves.length - 1];
  if (!des || !lance || !lance.refutationUci || !lance.evaluation) return undefined;
  const brancasPerderam = des.loser === 'white';
  // gave up on the opponent's turn: there is no move of theirs to show
  if ((lance.fen.split(' ')[1] === 'w') !== brancasPerderam) return undefined;
  const melhor = playGame(lance.fen, lance.refutationUci);
  if (!melhor) return undefined;
  const av = evaluationForSide(lance.evaluation, brancasPerderam);
  // better for them and not declared as a resignation: most likely a loss on time or by abandonment
  if (!des.declared && (av.mate !== undefined ? av.mate > 0 : (av.cp ?? 0) >= UNLIKELY_RESIGN_LIMIT)) return undefined;
  const perdida = av.mate !== undefined ? av.mate < 0 : (av.cp ?? 0) <= LOST_LIMIT;
  return {
    id: 'resign',
    question: msg('ask.resign'),
    answer: [perdida ? msg('ans.resign_lost', { best: melhor.san }) : msg('ans.resign_ok', { best: melhor.san, state: positionState(av) })],
  };
}

/**
 * The questions for move `ply` (1 = first move of the game), in the order they usually appear. Empty when there is
 * nothing to answer.
 */
export function questionsForMove(d: GameDetail, ply: number): Question[] {
  const lance = d.moves[ply - 1];
  if (!lance) return [];
  const desistencia = ply === d.moves.length ? resignationQuestion(d) : undefined;
  const inaccuracy = !deservesQuestions(lance) && deservesInaccuracyQuestions(d, lance);
  if (!deservesQuestions(lance) && !inaccuracy) return desistencia ? [desistencia] : [];
  const fenAntes = ply === 1 ? d.initialFen : d.moves[ply - 2]!.fen;
  const brancas = lance.side === 'white';
  /** the evaluation (stored from White's side) seen by whoever moved, in words */
  const meu = (a: Evaluation): Msg => positionState(evaluationForSide(a, brancas));
  const mate = lance.evaluation?.mate;
  const mateContra = mate !== undefined && lance.evaluation?.end === undefined && mate * (brancas ? 1 : -1) < 0 ? Math.abs(mate) : undefined;
  const perguntas: Question[] = [];

  // 1. Foi erro mesmo? Quanto custou?
  let custo: Msg;
  if (lance.missedMate !== undefined) custo = msg('ans.cost_missed_mate', { n: lance.missedMate, san: lance.san });
  else if (mateContra !== undefined) custo = msg('ans.cost_to_mate', { san: lance.san, from: meu(lance.evalBefore!), n: mateContra });
  else if (inaccuracy) custo = msg('ans.cost_inaccuracy', { san: lance.san, from: meu(lance.evalBefore!), to: meu(lance.evaluation!) });
  else custo = msg(lance.nags.includes(4) ? 'ans.cost_blunder' : 'ans.cost_mistake', { san: lance.san, from: meu(lance.evalBefore!), to: meu(lance.evaluation!) });
  perguntas.push({ id: 'cost', question: msg('ask.cost'), answer: [custo] });

  // 2. What should I have played?
  const melhores = lance.alternatives ?? [];
  const melhor = melhores[0];
  if (lance.best && melhor) {
    const resposta: Msg[] = [msg('ans.should', { best: lance.best, state: positionState(melhor) })];
    const tambem = melhores.slice(1).filter((alt) => {
      const perto = melhor.cp !== undefined && alt.cp !== undefined && melhor.mate === undefined && alt.mate === undefined && melhor.cp - alt.cp <= ALTERNATIVE_MARGIN;
      return alt.uci !== lance.uci && perto;
    });
    if (tambem.length > 0) resposta.push(msg('ans.also_good', { count: tambem.length, list: tambem.map((a) => a.san).join(', ') }));
    resposta.push(msg(lance.rank === 2 ? 'ans.rank_2' : lance.rank === 3 ? 'ans.rank_3' : 'ans.rank_out'));
    perguntas.push({ id: 'should', question: msg('ask.should'), answer: resposta });
  }

  // 3. Why not this move? The cause comes from the opponent's reply (undefended piece, tactic, mate or positional)
  const tipo = classifyMistake({ fenBefore: fenAntes, played: lance.uci, answer: lance.refutationUci, number: lance.number, mateAgainst: mateContra });
  // a quiet reply that attacks a piece is something to see, even if the label stays "no immediate tactic"
  const ameaca = quietThreat(fenAntes, lance.uci, lance.refutationUci);
  const fraseAmeaca: Msg[] = [];
  if (ameaca) {
    const alvo = { reply: ameaca.reply, piece: ameaca.piece, square: ameaca.square };
    fraseAmeaca.push(msg(ameaca.trapped ? 'ans.threat_trapped' : 'ans.threat_attacks', alvo));
    if (ameaca.blockedByMe) fraseAmeaca.push(msg('ans.threat_blocked', { san: lance.san }));
  }
  if (lance.missedMate !== undefined) {
    // a forced mate was let go: saying "the position got worse" would be wrong when it is still winning
    const razao = lance.best
      ? msg('ans.why_not_mate', { n: lance.missedMate, best: lance.best, state: meu(lance.evaluation!) })
      : msg('ans.why_not_mate_nobest', { n: lance.missedMate, state: meu(lance.evaluation!) });
    perguntas.push({ id: 'why_not', question: msg('ask.why_not', { san: lance.san }), answer: [razao] });
  } else if (tipo?.key === 'positional' && ameaca) perguntas.push({ id: 'why_not', question: msg('ask.why_not', { san: lance.san }), answer: fraseAmeaca });
  else if (tipo) perguntas.push({ id: 'why_not', question: msg('ask.why_not', { san: lance.san }), answer: [msg('ans.because', { reason: tipo.reason })] });

  // 4. Why was the engine's move better?
  if (lance.best && lance.bestUci && melhor) {
    const ef = playGame(fenAntes, lance.bestUci);
    const resposta: Msg[] = [];
    if (ef?.capture) resposta.push(msg('ans.best_capture', { best: lance.best, piece: ef.capture.piece, square: ef.capture.square }));
    else if (ef?.check) resposta.push(msg('ans.best_check', { best: lance.best }));
    resposta.push(...ideaSentences(fenAntes, lance.bestUci, lance.best));
    resposta.push(msg('ans.best_vs', { best: lance.best, a: positionState(melhor), san: lance.san, b: meu(lance.evaluation!) }));
    perguntas.push({ id: 'why_best', question: msg('ask.why_best', { best: lance.best }), answer: resposta });
  }

  // 5. What can the opponent do now? (the engine's best reply to the position after the move)
  if (lance.refutationUci) {
    const ef = playGame(lance.fen, lance.refutationUci);
    if (ef) {
      const resposta: Msg[] = [msg('ans.reply', { san: ef.san })];
      if (ef.capture) resposta.push(msg('ans.reply_captures', ef.capture));
      // the capture may be the small part: the piece it goes on to attack and that cannot be saved
      const presa = captureTraps(fenAntes, lance.uci, lance.refutationUci);
      if (presa) resposta.push(msg('ans.reply_traps', presa));
      resposta.push(...fraseAmeaca);
      if (ef.san.includes('#')) resposta.push(msg('ans.reply_checkmate'));
      else {
        if (ef.check) resposta.push(msg('ans.reply_check'));
        resposta.push(mateContra !== undefined ? msg('ans.reply_mate', { n: mateContra }) : msg('ans.reply_after', { state: meu(lance.evaluation!) }));
      }
      perguntas.push({ id: 'threat', question: msg('ask.threat'), answer: resposta });
    }
  }
  if (desistencia) perguntas.push(desistencia);
  return perguntas;
}
