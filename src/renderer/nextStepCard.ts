import type { TextKey } from '../core/i18n';
import { nextStep, todaysPractice, type Practice, type Side } from '../core/nextStep';
import type { ProfileGame } from '../core/profile';
import { whatIf } from '../core/whatIf';
import { t } from './language';
import { makeElement, formatDate } from './ui';

/** The strength the player chose as a goal in "What if you converted more?". */
export const GOAL_KEY = 'whatIfGoal';
/** Each side keeps its own three games of the day. */
const PRACTICE_KEY: Record<Side, string> = { green: 'nextStepPractice', red: 'nextStepPracticeRed' };

/**
 * "Do this next": one thing to work on and three games for today. It shows in two places (the Charts and the Games
 * screen with no game open), so it takes the box, the games, the side and how to open one. Training variations are left out.
 */
export function drawNextStepCard(box: HTMLElement, all: ProfileGame[], side: Side, open: (id: string, ply: number) => void): void {
  box.replaceChildren();
  box.classList.toggle('lado-vermelho', side === 'red');
  box.classList.toggle('lado-verde', side === 'green');
  const games = all.filter((p) => !p.fromFen);
  const step = nextStep(games, side);
  box.hidden = !step;
  if (!step) return;
  const ask: Record<typeof step.kind, TextKey> = {
    tactic: 'ui.next.ask.tactic',
    loose_piece: 'ui.next.ask.loose_piece',
    mate: 'ui.next.ask.mate',
    positional: 'ui.next.ask.positional',
  };
  // the chess word behind the task, in plain language: a beginner may not know it (it says what the app really counts)
  const word: Record<typeof step.kind, TextKey> = {
    tactic: 'ui.next.word.tactic',
    loose_piece: 'ui.next.word.loose_piece',
    mate: 'ui.next.word.mate',
    positional: 'ui.next.word.positional',
  };
  const [term = '', ...meaning] = t(word[step.kind]).split(': ');
  const lesson = makeElement('p', 'mini-aula');
  lesson.append(makeElement('strong', undefined, `${term}: `), meaning.join(': '));

  let kept: Practice | undefined;
  try {
    kept = (JSON.parse(localStorage.getItem(PRACTICE_KEY[side]) ?? 'null') as Practice | null) ?? undefined;
  } catch {
    kept = undefined;
  }
  const day = todaysPractice(step.games.map((g) => g.id), kept, new Date().toLocaleDateString('en-CA'));
  localStorage.setItem(PRACTICE_KEY[side], JSON.stringify(day));
  box.append(
    makeElement('div', 'selo', t('ui.next.badge')),
    makeElement('h2', undefined, t(side === 'red' ? 'ui.next.title.red' : 'ui.next.title.green')),
    makeElement('p', 'frase-guia', t(side === 'red' ? 'ui.next.task.red' : 'ui.next.task.green', { question: t(ask[step.kind]) })),
    makeElement('p', undefined, t(side === 'red' ? 'ui.next.why.red' : 'ui.next.why.green', { share: step.share })),
    lesson,
    makeElement('p', 'so-na-tela', t('ui.next.today')),
  );
  const buttons = makeElement('div', 'proximo-botoes');
  const byId = new Map(step.games.map((g) => [g.id, g]));
  day.ids.forEach((id, i) => {
    const g = byId.get(id)!;
    const done = day.opened.includes(id);
    const b = makeElement('button', 'amarelo', `${done ? '✓ ' : ''}${t('ui.next.game', { n: i + 1, opponent: g.opponent })}`);
    b.type = 'button';
    b.title = formatDate(g.date);
    b.addEventListener('click', () => {
      localStorage.setItem(PRACTICE_KEY[side], JSON.stringify({ ...day, opened: [...new Set([...day.opened, id])] }));
      drawNextStepCard(box, all, side, open);
      open(g.id, g.ply);
    });
    buttons.append(b);
  });
  box.append(buttons);
  if (day.ids.every((id) => day.opened.includes(id))) box.append(makeElement('p', 'frase-guia', t('ui.next.done')));
  // the goal is computed from the advantages won, so it belongs to the green card only
  const r = side === 'green' ? whatIf(games, Number(localStorage.getItem(GOAL_KEY)) || undefined) : undefined;
  if (r) {
    const pct = (n: number): number => Math.round(n * 100);
    box.append(makeElement('p', 'meta', r.needed ? t('ui.next.goal', { n: r.target, now: pct(r.today.conversion), need: pct(r.needed.conversion) }) : t('ui.next.goal_far', { n: r.target })));
  }
}
