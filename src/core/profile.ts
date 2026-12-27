import { openingAt } from './openings';
import { gameExtras, type GameExtras } from './fullReport';
import { gameHabits, habitRows, knightForkPly, knightLeftPly, type Habit, type HabitRow } from './habits';
import { kindOf } from './seeable';
import { BLOW_GROUPS, whereBlow, whereGift, type Blow, type Gift } from './blow';
import { motifOf, MOTIFS, type Motif } from './motif';
import type { ErrorKey, MistakeType } from './mistakes';
import { emptyBands, NUM_BANDS, sidePoints, type PaceBands, type Side, type SideResult, type FullSummary } from './report';
import type { GameDetail } from './gameDetail';
import { resignationOf, WON_LIMIT, UNLIKELY_RESIGN_LIMIT, LOST_LIMIT } from './resignation';
import { msg, type TextKey, type Param, type Msg } from './i18n';

/**
 * The player's profile from THEIR games: a light record per game (PartidaPerfil), filters and a diagnosis that finds
 * the main weak spot (the profile's "BASE"). No Electron or Node: it runs in the UI and in the main process.
 */

/**
 * The "version" of each game's record in the on-disk cache (`cachePerfil.ts`). It GOES UP whenever what
 * `partidaDoResumo` returns or the way it is computed changes (a new field, a new mistake rule...), otherwise the
 * program would show old records. The cachePerfil test reminds you of this when the fields change.
 */
export const PROFILE_VERSION = 23;

export interface ProfileGame {
  id: string;
  /** YYYY.MM.DD (may be incomplete, with "?") */
  date: string;
  origin: string;
  color: Side;
  result: SideResult;
  opponent: string;
  opponentElo?: number;
  /** the user's own rating at the start of the game, as the site wrote it in the PGN */
  myElo?: number;
  /** the pace as it comes in the PGN ("600+0") and the UTC time, to order games from the same day */
  timeControl?: string;
  utcTime?: string;
  /** opening family (the name before the colon), in English as it comes in the PGN */
  opening: string;
  moves: number;
  avgLoss: number | null;
  accuracy: number | null;
  /** average loss and number of moves measured in each phase (1–10, 11–20, 21–30, 31+) */
  phases: { moves: number; avgLoss: number | null }[];
  /** set-ups repeated in the first moves (absent when the game is too short to tell) */
  habits?: Habit[];
  /** an opponent's knight checked the king and attacked a rook in the first 20 moves */
  forked?: boolean;
  /** half-move on which the king's knight first left home; null when it never did */
  knightLeft?: number | null;
  peak: number | null;
  peakPly: number | null;
  peakMoveNumber: number | null;
  unconvertedAdvantage: boolean;
  missedMates: number;
  /** the moves that let a mate go (for the boards of the report) */
  mateList?: { ply: number; number: string; san: string }[];
  /** clear mistakes the opponent made while I was not lost, and how many my next move wasted */
  chances?: { given: number; wasted: number };
  /** the chances my next move wasted, one by one (for the "chances you let go" list) */
  wastedList?: { ply: number; number: string; san: string; given: string; best?: string; kind?: ErrorKey; /** where the best move was */ gift?: Gift; /** its name, when it has one */ motif?: Motif }[];
  /**
   * the chances I did take (the mirror of `wastedList`): where the engine's best move was and its name
   */
  takenList?: { ply: number; number?: string; san?: string; gift?: Gift; motif?: Motif }[];
  blunders: number;
  /** the heaviest move (loss >= 100 in a position not yet lost) */
  decisive?: { ply: number; number: string; san: string; loss: number; mistakeType?: MistakeType; /** where the reply hit */ blow?: Blow; /** the name of the reply, when it has one */ motif?: Motif };
  /**
   * present when the user lost and the game did not end in mate or in a loss on time that the PGN states: the last
   * half-move played and the evaluation there, from the user's side in points (null when the game has no evaluation). Low
   * evaluations are resignations; high ones are most likely a loss on time or a lost connection the PGN does not mention.
   */
  resignation?: { ply: number; evalCp: number | null; /** the PGN says it was a resignation */ declared?: boolean };
  /** a loss decided by a single serious mistake in a position that was still equal or better */
  lossByOneMove: boolean;
  /** moves with a known time: fast ones (< 4 s), serious mistakes and serious mistakes played fast */
  pace?: { measured: number; fast: number; blunders: number; fastBlunders: number; bands?: PaceBands };
  source: 'analise' | 'pgn';
  fromFen: boolean;
  /** per-move numbers for the Report tab */
  extras?: GameExtras;
}

/** Where the reply to the heaviest move hit (only when that reply is a capture or a check). */
function blowOf(d: GameDetail, ply: number, kind: ErrorKey | undefined): Blow | undefined {
  const m = d.moves[ply - 1];
  if (!m || (kind !== 'tactic' && kind !== 'loose_piece')) return undefined;
  return whereBlow(ply === 1 ? d.initialFen : d.moves[ply - 2]!.fen, m.uci, m.refutationUci ?? d.moves[ply]?.uci);
}

/** Where the best move was in a chance I let go (`ply` is my move; theirs is the one before). */
function giftOf(d: GameDetail, ply: number): Gift | undefined {
  const mine = d.moves[ply - 1];
  const theirs = d.moves[ply - 2];
  if (!mine || !theirs) return undefined;
  return whereGift(ply === 2 ? d.initialFen : d.moves[ply - 3]!.fen, theirs.uci, mine.bestUci, mine.missedMate !== undefined, mine.uci);
}

/** The name of the reply to the heaviest move (mates have their own kind). */
function replyMotif(d: GameDetail, ply: number, kind: ErrorKey | undefined): Motif | undefined {
  const m = d.moves[ply - 1];
  return m && kind !== 'mate' ? motifOf(m.fen, m.refutationUci ?? d.moves[ply]?.uci)?.motif : undefined;
}

/** The name of the best move in a chance I let go. */
function missedMotif(d: GameDetail, ply: number): Motif | undefined {
  const mine = d.moves[ply - 1];
  const theirs = d.moves[ply - 2];
  return mine && theirs && mine.missedMate === undefined ? motifOf(theirs.fen, mine.bestUci)?.motif : undefined;
}

/**
 * A chance I took (my move did not give the advantage back): where the engine's best move was and its name, the same
 * reading as for the ones I let go. `bestUci` only exists when the engine's move differs from mine, so without it the
 * best move is the one I played.
 */
function takenOf(d: GameDetail, ply: number): { ply: number; gift?: Gift; motif?: Motif } | undefined {
  const mine = d.moves[ply - 1];
  const theirs = d.moves[ply - 2];
  if (!mine || !theirs) return undefined;
  const best = mine.bestUci ?? mine.uci;
  const gift = whereGift(ply === 2 ? d.initialFen : d.moves[ply - 3]!.fen, theirs.uci, best, false);
  const motif = motifOf(theirs.fen, best)?.motif;
  return { ply, ...(gift ? { gift } : {}), ...(motif ? { motif } : {}) };
}

/** Builds a game's record from the summary (null if it is not possible to tell which side is yours). */
export function gameFromSummary(id: string, d: GameDetail, r: FullSummary, origem: string, deFen: boolean): ProfileGame | null {
  if (!r.me) return null;
  const eu = r.me === 'white' ? r.white : r.black;
  const adv = r.me === 'white' ? r.black : r.white;
  const decisivo = eu.criticalMoves[0];
  const desistiu = resignationOf(d);
  const ultimoLance = d.moves[d.moves.length - 1];
  const eloTexto = d.headers[r.me === 'white' ? 'BlackElo' : 'WhiteElo'];
  const elo = eloTexto ? Number(eloTexto) : NaN;
  const meuTexto = d.headers[r.me === 'white' ? 'WhiteElo' : 'BlackElo'];
  const meu = meuTexto && /^\d+$/.test(meuTexto) ? Number(meuTexto) : NaN;
  return {
    id,
    date: d.headers['UTCDate'] ?? d.headers['Date'] ?? '????.??.??',
    origin: origem,
    color: eu.side,
    result: eu.result,
    opponent: adv.name,
    opponentElo: Number.isFinite(elo) ? elo : undefined,
    myElo: Number.isFinite(meu) ? meu : undefined,
    timeControl: d.headers['TimeControl'],
    utcTime: d.headers['UTCTime'],
    opening: openingFamily(knownOpening(d) ?? openingAt(d.moves, d.moves.length)?.name),
    moves: eu.moves,
    avgLoss: eu.avgLoss,
    accuracy: eu.accuracy,
    phases: eu.phases.map((f) => ({ moves: f.moves, avgLoss: f.avgLoss })),
    habits: gameHabits(d.moves.map((m) => m.fen), eu.side),
    forked: knightForkPly(d.moves.map((m) => m.fen), eu.side) !== undefined,
    knightLeft: knightLeftPly(d.moves.map((m) => m.fen), eu.side),
    peak: eu.peak,
    peakPly: eu.peakPly,
    peakMoveNumber: eu.peakMoveNumber,
    unconvertedAdvantage: eu.unconvertedAdvantage,
    missedMates: eu.missedMates.length,
    mateList: eu.missedMates.map((m) => ({ ply: m.ply, number: m.number, san: m.san })),
    chances: { given: eu.chancesGiven, wasted: eu.wastedChances.length },
    wastedList: eu.wastedChances.map((w) => ({ ply: w.ply, number: w.number, san: w.san, given: w.given, best: w.best, kind: d.moves[w.ply - 1] ? kindOf(d, d.moves[w.ply - 1]!) : undefined, gift: giftOf(d, w.ply), motif: missedMotif(d, w.ply) })),
    takenList: eu.takenChances.flatMap((c) => {
      const taken = takenOf(d, c.ply);
      return taken ? [{ ...taken, number: c.number, san: c.san }] : [];
    }),
    blunders: eu.blunders,
    decisive: decisivo
      ? { ply: decisivo.ply, number: decisivo.number, san: decisivo.san, loss: decisivo.loss, mistakeType: decisivo.mistakeType, blow: blowOf(d, decisivo.ply, decisivo.mistakeType?.key), motif: replyMotif(d, decisivo.ply, decisivo.mistakeType?.key) }
      : undefined,
    resignation:
      desistiu && desistiu.loser === eu.side
        ? { ply: desistiu.ply, evalCp: ultimoLance?.evaluation ? sidePoints(ultimoLance.evaluation, eu.side) : null, ...(desistiu.declared ? { declared: true } : {}) }
        : undefined,
    lossByOneMove:
      eu.result === 'loss' && Boolean(decisivo) && decisivo!.loss >= 300 && sidePoints(decisivo!.evalBefore, eu.side) >= -100,
    pace: eu.pace,
    source: r.source,
    fromFen: deFen,
    extras: gameExtras(d, r),
  };
}

/** Opening with no name in the PGN. It is the stored value (data); the UI shows ui.charts.no_name. */
export const NO_NAME = 'Sem nome';

/** The opening name the game file brings, if it brings one. */
function knownOpening(d: GameDetail): string | undefined {
  const name = d.headers['Opening'];
  return name && name !== '?' ? name : undefined;
}

export function openingFamily(nome: string | undefined): string {
  const limpo = (nome ?? '').split(':')[0]?.trim();
  return limpo && limpo !== '?' ? limpo : NO_NAME;
}

/* ---------- filtros ---------- */

export interface ProfileFilter {
  origin?: string;
  color?: Side;
  /** only games from this date on (YYYY.MM.DD) */
  since?: string;
  opponent?: string;
  includeVariants?: boolean;
}

export function filterGames(todas: ProfileGame[], f: ProfileFilter): ProfileGame[] {
  const adv = f.opponent?.trim().toLowerCase();
  return todas.filter(
    (p) =>
      p.result !== 'unknown' &&
      (f.includeVariants || !p.fromFen) &&
      (!f.origin || p.origin === f.origin) &&
      (!f.color || p.color === f.color) &&
      (!f.since || p.date >= f.since) &&
      (!adv || p.opponent.toLowerCase().includes(adv)),
  );
}

/* ---------- numbers ---------- */

const PHASE_NAMES = ['1–10', '11–20', '21–30', '31+'];
const average = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (parte: number, total: number): number => (total ? Math.round((parte / total) * 100) : 0);

export interface OpeningLine {
  name: string;
  color: Side;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface Aggregate {
  n: number;
  wins: number;
  draws: number;
  losses: number;
  /** points / games, in % (win 1, draw 0.5) */
  scoreRate: number;
  avgLoss: number | null;
  accuracy: number | null;
  phases: { name: string; avgLoss: number | null; games: number; badGames: number }[];
  advantage: { games: number; won: number; unconverted: number; rate: number };
  mates: { total: number; games: number };
  /** the opponent's mistakes: how many they made and how many I let go */
  chances: { given: number; wasted: number; games: number };
  lossesByOneMove: number;
  /**
   * what the single mistakes are made of: how many were an undefended piece, an allowed tactic, a suffered mate or a
   * positional worsening
   */
  mistakeTypes: { key: ErrorKey; label: Msg; n: number; percent: number; ids: string[] }[];
  /** of the one-move losses punished by a capture or a check: where the blow hit */
  blows: { key: Blow; n: number; ids: string[] }[];
  /** the named tactics among the replies that decided one-move losses (mates apart), out of `replies` */
  motifs: { replies: number; found: { key: Motif; n: number; ids: string[] }[] };
  /**
   * sum of the moves with a clock: fast ones, serious mistakes and fast serious mistakes (and in how many games there
   * was a fast serious mistake)
   */
  pace: { measured: number; fast: number; blunders: number; fastBlunders: number; gamesWithFastBlunder: number; bands: PaceBands };
  openings: OpeningLine[];
  porMes: { month: string; games: number; avgLoss: number | null; accuracy: number | null; scoreRate: number }[];
  habits: HabitRow[];
}

export const MISTAKE_LABEL: Record<ErrorKey, TextKey> = {
  loose_piece: 'finding.cause.loose',
  tactic: 'finding.cause.tactic',
  mate: 'finding.cause.mate',
  positional: 'finding.cause.positional',
};
export const MISTAKE_ORDER: ErrorKey[] = ['loose_piece', 'tactic', 'mate', 'positional'];

function mistakeTypes(erros: ProfileGame[]): Aggregate['mistakeTypes'] {
  const comTipo = erros.filter((p) => p.decisive?.mistakeType);
  return MISTAKE_ORDER.map((key) => {
    const dessa = comTipo.filter((p) => p.decisive!.mistakeType!.key === key);
    return { key: key, label: msg(MISTAKE_LABEL[key]), n: dessa.length, percent: pct(dessa.length, comTipo.length), ids: dessa.map((p) => p.id) };
  }).filter((t) => t.n > 0);
}

function blows(losses: ProfileGame[]): Aggregate['blows'] {
  return BLOW_GROUPS.flatMap((g) => g.blows).map((key) => {
    const ids = losses.filter((p) => p.decisive?.blow === key).map((p) => p.id);
    return { key, n: ids.length, ids };
  });
}

function motifs(losses: ProfileGame[]): Aggregate['motifs'] {
  const replies = losses.filter((p) => p.decisive && p.decisive.mistakeType?.key !== 'mate');
  return {
    replies: replies.length,
    found: MOTIFS.map((key) => {
      const ids = replies.filter((p) => p.decisive!.motif === key).map((p) => p.id);
      return { key, n: ids.length, ids };
    }),
  };
}

/** Adds up, band by band, what each game measured of the pace (games without bands count as empty). */
function sumBands(ps: ProfileGame[]): PaceBands {
  const soma = emptyBands();
  for (const p of ps) {
    const f = p.pace?.bands;
    if (!f) continue;
    for (let i = 0; i < NUM_BANDS; i++) {
      soma.moves[i] = (soma.moves[i] ?? 0) + (f.moves[i] ?? 0);
      soma.blunders[i] = (soma.blunders[i] ?? 0) + (f.blunders[i] ?? 0);
      soma.loss[i] = (soma.loss[i] ?? 0) + (f.loss[i] ?? 0);
    }
  }
  return soma;
}

export function aggregate(ps: ProfileGame[]): Aggregate {
  const n = ps.length;
  const vitorias = ps.filter((p) => p.result === 'win').length;
  const empates = ps.filter((p) => p.result === 'draw').length;
  const derrotas = ps.filter((p) => p.result === 'loss').length;

  const fases = PHASE_NAMES.map((name, i) => {
    const valores = ps.map((p) => p.phases[i]).filter((f): f is { moves: number; avgLoss: number } => Boolean(f) && f!.avgLoss !== null);
    const m = average(valores.map((f) => f.avgLoss));
    return { name: name, avgLoss: m === null ? null : Math.round(m), games: valores.length, badGames: valores.filter((f) => f.avgLoss >= 100).length };
  });

  const comVantagem = ps.filter((p) => p.peak !== null && p.peak >= 300);
  const ganhas = comVantagem.filter((p) => p.result === 'win').length;

  const abertura = new Map<string, OpeningLine>();
  for (const p of ps) {
    const chave = `${p.color}|${p.opening}`;
    const l = abertura.get(chave) ?? { name: p.opening, color: p.color, games: 0, wins: 0, draws: 0, losses: 0 };
    l.games++;
    if (p.result === 'win') l.wins++;
    else if (p.result === 'draw') l.draws++;
    else l.losses++;
    abertura.set(chave, l);
  }

  const meses = new Map<string, ProfileGame[]>();
  for (const p of ps) {
    const m = /^(\d{4})\.(\d{2})/.exec(p.date);
    if (m) meses.set(`${m[1]}-${m[2]}`, [...(meses.get(`${m[1]}-${m[2]}`) ?? []), p]);
  }

  const mp = average(ps.map((p) => p.avgLoss).filter((x): x is number => x !== null));
  const pr = average(ps.map((p) => p.accuracy).filter((x): x is number => x !== null));
  return {
    n,
    wins: vitorias,
    draws: empates,
    losses: derrotas,
    scoreRate: n ? Math.round(((vitorias + empates / 2) / n) * 100) : 0,
    avgLoss: mp === null ? null : Math.round(mp),
    accuracy: pr === null ? null : Math.round(pr * 10) / 10,
    phases: fases,
    advantage: {
      games: comVantagem.length,
      won: ganhas,
      unconverted: ps.filter((p) => p.unconvertedAdvantage).length,
      rate: pct(ganhas, comVantagem.length),
    },
    mates: { total: ps.reduce((s, p) => s + p.missedMates, 0), games: ps.filter((p) => p.missedMates > 0).length },
    chances: {
      given: ps.reduce((s, p) => s + (p.chances?.given ?? 0), 0),
      wasted: ps.reduce((s, p) => s + (p.chances?.wasted ?? 0), 0),
      games: ps.filter((p) => (p.chances?.wasted ?? 0) > 0).length,
    },
    lossesByOneMove: ps.filter((p) => p.lossByOneMove).length,
    mistakeTypes: mistakeTypes(ps.filter((p) => p.lossByOneMove)),
    blows: blows(ps.filter((p) => p.lossByOneMove)),
    motifs: motifs(ps.filter((p) => p.lossByOneMove)),
    pace: {
      measured: ps.reduce((s, p) => s + (p.pace?.measured ?? 0), 0),
      fast: ps.reduce((s, p) => s + (p.pace?.fast ?? 0), 0),
      blunders: ps.reduce((s, p) => s + (p.pace?.blunders ?? 0), 0),
      fastBlunders: ps.reduce((s, p) => s + (p.pace?.fastBlunders ?? 0), 0),
      gamesWithFastBlunder: ps.filter((p) => (p.pace?.fastBlunders ?? 0) > 0).length,
      bands: sumBands(ps),
    },
    openings: [...abertura.values()].sort((a, b) => b.games - a.games),
    habits: habitRows(ps),
    porMes: [...meses.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, jogos]) => {
        const m1 = average(jogos.map((p) => p.avgLoss).filter((x): x is number => x !== null));
        const p1 = average(jogos.map((p) => p.accuracy).filter((x): x is number => x !== null));
        const pts = jogos.filter((p) => p.result === 'win').length + jogos.filter((p) => p.result === 'draw').length / 2;
        return {
          month: month,
          games: jogos.length,
          avgLoss: m1 === null ? null : Math.round(m1),
          accuracy: p1 === null ? null : Math.round(p1 * 10) / 10,
          scoreRate: Math.round((pts / jogos.length) * 100),
        };
      }),
  };
}

/* ---------- diagnosis: which is the profile's BASE ---------- */

export type Severity = 'alta' | 'media' | 'baixa';

export interface Finding {
  id: 'advantage' | 'mate' | 'oneMove' | 'pace' | 'phase' | 'opening' | 'notLost';
  /** "You reach advantages and do not convert them" (the UI translates with `dizer`) */
  title: Msg;
  /** the big number on the card ("65") and what it counts ("games") */
  number: string;
  caption: Msg;
  /** a sentence with the numbers, speaking to the player */
  sentence: Msg;
  /** what to do about it */
  training: Msg;
  /** how many games were affected (the findings are sorted by it) */
  games: number;
  /** the games that make up the finding (for the user to click and see each one) */
  ids: string[];
  /**
   * what the finding is made of, when it can be said (e.g. of the single mistakes, how many were an undefended piece)
   */
  composition?: { label: Msg; n: number; percent: number; ids: string[] }[];
  /** % of the analyzed games */
  percent: number;
  severity: Severity;
}
export interface Diagnosis {
  /** number of games needed for the diagnosis to make sense */
  minimumSample: number;
  sufficient: boolean;
  /** the weak spot that affected the most games: the profile's BASE */
  base: Finding | null;
  others: Finding[];
}

const MIN_SAMPLE = 10;
/** Fewest early resignations for the finding to appear (fewer than this is not a pattern). */
const MIN_RESIGNATIONS = 5;

const severityOf = (percentual: number): Severity => (percentual >= 15 ? 'alta' : percentual >= 7 ? 'media' : 'baixa');

const openingName = (nome: string): Param => (nome === NO_NAME ? msg('ui.charts.no_name') : nome);

export function diagnose(ps: ProfileGame[], a: Aggregate = aggregate(ps)): Diagnosis {
  if (a.n < MIN_SAMPLE) return { minimumSample: MIN_SAMPLE, sufficient: false, base: null, others: [] };
  const achados: Finding[] = [];
  const mk = (x: Omit<Finding, 'percent' | 'severity'>): Finding => ({ ...x, percent: pct(x.games, a.n), severity: severityOf(pct(x.games, a.n)) });
  const idsDe = (cond: (p: ProfileGame) => boolean) => ps.filter(cond).map((p) => p.id);

  if (a.advantage.unconverted > 0) {
    achados.push(
      mk({
        id: 'advantage',
        title: msg('finding.advantage.title'),
        number: String(a.advantage.unconverted),
        caption: msg('finding.advantage.caption'),
        sentence: msg('finding.advantage.text', {
          n: a.advantage.unconverted,
          total: a.n,
          pct: pct(a.advantage.unconverted, a.n),
          games: a.advantage.games,
          won: a.advantage.won,
          rate: a.advantage.rate,
        }),
        training: msg('finding.advantage.train'),
        games: a.advantage.unconverted,
        ids: idsDe((p) => p.unconvertedAdvantage),
      }),
    );
  }
  if (a.mates.total > 0) {
    achados.push(
      mk({
        id: 'mate',
        title: msg('finding.mate.title'),
        number: String(a.mates.total),
        caption: msg('finding.mate.caption', { games: a.mates.games }),
        sentence: msg('finding.mate.text', { total: a.mates.total, games: a.mates.games, pct: pct(a.mates.games, a.n) }),
        training: msg('finding.mate.train'),
        games: a.mates.games,
        ids: idsDe((p) => p.missedMates > 0),
      }),
    );
  }
  if (a.lossesByOneMove > 0) {
    achados.push(
      mk({
        id: 'oneMove',
        title: msg('finding.single.title'),
        number: String(a.lossesByOneMove),
        caption: msg('finding.single.caption'),
        sentence: msg('finding.single.text', { n: a.lossesByOneMove, losses: a.losses, pct: pct(a.lossesByOneMove, a.losses) }),
        training: msg('finding.single.train'),
        games: a.lossesByOneMove,
        ids: idsDe((p) => p.lossByOneMove),
        composition: a.mistakeTypes.map((t) => ({ label: t.label, n: t.n, percent: t.percent, ids: t.ids })),
      }),
    );
  }
  // tunnel vision: serious mistakes played too fast (only when the data shows this really stands out)
  const r = a.pace;
  if (r.blunders >= 15 && r.measured >= 200 && r.fast > 0) {
    const partGraves = r.fastBlunders / r.blunders;
    const partLances = r.fast / r.measured;
    if (partGraves >= partLances * 1.3 && r.gamesWithFastBlunder > 0) {
      achados.push(
        mk({
          id: 'pace',
          title: msg('finding.pace.title'),
          number: `${Math.round(partGraves * 100)}%`,
          caption: msg('finding.pace.caption'),
          sentence: msg('finding.pace.text', {
            fast: r.fastBlunders,
            total: r.blunders,
            pct: Math.round(partGraves * 100),
            pctMoves: Math.round(partLances * 100),
            games: r.gamesWithFastBlunder,
          }),
          training: msg('finding.pace.train'),
          games: r.gamesWithFastBlunder,
          ids: idsDe((p) => (p.pace?.fastBlunders ?? 0) > 0),
        }),
      );
    }
  }
  const piorFase = [...a.phases].filter((f) => f.avgLoss !== null && f.games >= 10).sort((x, y) => (y.avgLoss ?? 0) - (x.avgLoss ?? 0))[0];
  if (piorFase && a.avgLoss !== null && (piorFase.avgLoss ?? 0) >= a.avgLoss * 1.15 && piorFase.badGames > 0) {
    const indiceFase = PHASE_NAMES.indexOf(piorFase.name);
    const nome = msg(piorFase.name === '1–10' ? 'finding.phase.opening' : piorFase.name === '31+' ? 'finding.phase.endgame' : 'finding.phase.middlegame');
    achados.push(
      mk({
        id: 'phase',
        title: msg('finding.phase.title', { name: nome, phase: piorFase.name }),
        number: `${piorFase.avgLoss} cp`,
        caption: msg('finding.phase.caption', { phase: piorFase.name, avg: a.avgLoss }),
        sentence: msg('finding.phase.text', { phase: piorFase.name, loss: piorFase.avgLoss ?? 0, avg: a.avgLoss, games: piorFase.badGames }),
        training: msg('finding.phase.train', { phase: piorFase.name }),
        games: piorFase.badGames,
        ids: idsDe((p) => (p.phases[indiceFase]?.avgLoss ?? 0) >= 100),
      }),
    );
  }
  const geral = a.n ? (a.wins + a.draws / 2) / a.n : 0;
  const pior = a.openings
    .filter((l) => l.games >= 8 && l.losses >= 5)
    .map((l) => ({ l, scoreRate: (l.wins + l.draws / 2) / l.games }))
    .filter((x) => x.scoreRate <= geral - 0.12)
    .sort((x, y) => y.l.losses - x.l.losses)[0];
  if (pior) {
    const lado = msg(pior.l.color === 'white' ? 'side.white' : 'side.black');
    achados.push(
      mk({
        id: 'opening',
        title: msg('finding.opening.title', { name: openingName(pior.l.name) }),
        number: String(pior.l.losses),
        caption: msg('finding.opening.caption', { name: openingName(pior.l.name), side: lado }),
        sentence: msg('finding.opening.text', {
          side: lado,
          name: openingName(pior.l.name),
          games: pior.l.games,
          score: Math.round(pior.scoreRate * 100),
          avg: Math.round(geral * 100),
        }),
        training: msg('finding.opening.train'),
        games: pior.l.losses,
        ids: idsDe((p) => p.opening === pior.l.name && p.color === pior.l.color && p.result === 'loss'),
      }),
    );
  }

  // games lost although the engine did not see the position as lost. Three kinds: the user resigned an unlost position; the
  // user resigned a position the engine saw as WON (the PGN says it was a resignation); or the game ended in a won position
  // and the PGN does not say why (often the clock or a lost connection). Worse than a mistake, because nothing went wrong on
  // the board. One finding, always high severity, made of the three.
  const comAval = ps.filter((p) => p.resignation && p.resignation.evalCp !== null);
  const aval = (p: ProfileGame): number => p.resignation!.evalCp!;
  const desistidas = comAval.filter((p) => aval(p) > LOST_LIMIT && aval(p) < WON_LIMIT && (aval(p) < UNLIKELY_RESIGN_LIMIT || p.resignation!.declared));
  const desistidasGanhas = comAval.filter((p) => aval(p) >= WON_LIMIT && p.resignation!.declared);
  const semMotivo = comAval.filter((p) => aval(p) >= WON_LIMIT && !p.resignation!.declared);
  const naoPerdidas = [...desistidas, ...desistidasGanhas, ...semMotivo];
  if (naoPerdidas.length >= MIN_RESIGNATIONS) {
    const linha = (label: Msg, lista: ProfileGame[]) => ({ label: label, n: lista.length, percent: pct(lista.length, naoPerdidas.length), ids: lista.map((p) => p.id) });
    const desistiu = desistidas.length + desistidasGanhas.length;
    achados.push({
      ...mk({
        id: 'notLost',
        title: msg('finding.notlost.title'),
        number: String(naoPerdidas.length),
        caption: msg('finding.notlost.caption'),
        sentence: msg('finding.notlost.text', {
          n: naoPerdidas.length,
          losses: a.losses,
          pct: pct(naoPerdidas.length, a.losses),
          resigned: desistiu,
          won: desistidasGanhas.length > 0 ? msg('finding.notlost.of_won', { n: desistidasGanhas.length }) : '',
          rest: semMotivo.length > 0 ? msg('finding.notlost.unknown', { n: semMotivo.length }) : '',
        }),
        training: msg('finding.notlost.train'),
        games: naoPerdidas.length,
        ids: naoPerdidas.map((p) => p.id),
        composition: [
          ...(desistidas.length > 0 ? [linha(msg('finding.notlost.resigned'), desistidas)] : []),
          ...(desistidasGanhas.length > 0 ? [linha(msg('finding.notlost.resigned_won'), desistidasGanhas)] : []),
          ...(semMotivo.length > 0 ? [linha(msg('finding.notlost.won'), semMotivo)] : []),
        ],
      }),
      severity: 'alta',
    });
  }

  // the weak phase says WHERE things go wrong, and the games that were not lost are not causes of the losses either: none of them
  // is ever the BASE, they only appear after the causes (the not-lost games first, then the phase)
  const ordemLateral: Record<string, number> = { notLost: 0, phase: 1 };
  const lateral = (x: Finding): boolean => x.id in ordemLateral;
  const causas = achados.filter((x) => !lateral(x)).sort((x, y) => y.games - x.games);
  const depois = achados.filter(lateral).sort((x, y) => ordemLateral[x.id]! - ordemLateral[y.id]!);
  return { minimumSample: MIN_SAMPLE, sufficient: true, base: causas[0] ?? null, others: [...causas.slice(1), ...depois] };
}