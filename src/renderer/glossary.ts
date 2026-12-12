import type { TextKey } from '../core/i18n';
import { findTerms, glossaryEntries, type GlossaryEntry, type GlossaryId } from '../core/glossary';
import { onLanguageChange, t } from './language';
import { makeElement } from './ui';

/**
 * The glossary on screen: a small "?" after each hard term (undefended piece, allowed tactic, cp…) that opens a short
 * box. It only applies in the areas marked with data-glossario (findings, summary, comment, questions) and only the
 * first time the term appears in each area, so as not to fill the screen. An observer takes care of the texts the
 * program draws.
 */

const ROOT = '[data-glossario]';
/** where the text is the user's, a button's or a field's: the glossary does not touch it there */
const OUTSIDE = 'button, a, select, option, textarea, input, script, style, .gloss, .gloss-caixa';

let entries: GlossaryEntry[] | undefined;
const ofLanguage = (): GlossaryEntry[] => (entries ??= glossaryEntries(t));

let observer: MutationObserver | undefined;
let pending = new Set<Node>();
let scheduled = false;

function textsOf(no: Node): Text[] {
  if (no.nodeType === Node.TEXT_NODE) return [no as Text];
  if (no.nodeType !== Node.ELEMENT_NODE) return [];
  const achados: Text[] = [];
  const andador = document.createTreeWalker(no, NodeFilter.SHOW_TEXT);
  for (let n = andador.nextNode(); n; n = andador.nextNode()) achados.push(n as Text);
  return achados;
}

function annotateText(no: Text): void {
  const pai = no.parentElement;
  if (!pai || !no.isConnected || pai.closest(OUTSIDE)) return;
  const raiz = pai.closest(ROOT);
  if (!raiz) return;
  const ja = new Set<GlossaryId>();
  for (const b of raiz.querySelectorAll<HTMLElement>('.gloss')) ja.add(b.dataset['gloss'] as GlossaryId);
  const achados = findTerms(no.data, ofLanguage(), ja);
  // back to front, so earlier positions stay valid after each cut
  for (const a of achados.reverse()) {
    const termo = no.data.slice(a.start, a.end);
    const depois = no.splitText(a.end);
    const botao = makeElement('button', 'gloss', '?');
    botao.type = 'button';
    botao.dataset['gloss'] = a.id;
    botao.setAttribute('aria-label', t('gloss.aria', { term: termo }));
    botao.setAttribute('aria-expanded', 'false');
    pai.insertBefore(botao, depois);
  }
}

function processItem(): void {
  scheduled = false;
  const nos = [...pending];
  pending = new Set();
  for (const no of nos) for (const text of textsOf(no)) annotateText(text);
  observer?.takeRecords(); // the changes made here do not need to come back here
}

function schedule(no: Node): void {
  pending.add(no);
  if (scheduled) return;
  scheduled = true;
  setTimeout(processItem, 0); // not requestAnimationFrame: it stops when the window is hidden
}

/* ---------- a caixinha ---------- */

let box: HTMLElement | undefined;
let opened: HTMLElement | undefined;

function close(): void {
  box?.remove();
  box = undefined;
  opened?.setAttribute('aria-expanded', 'false');
  opened = undefined;
}

function open(botao: HTMLElement): void {
  close();
  const id = botao.dataset['gloss'] as GlossaryId;
  const c = makeElement('div', 'gloss-caixa');
  c.setAttribute('role', 'dialog');
  c.append(
    makeElement('strong', undefined, t(`gloss.${id}.title` as TextKey)),
    makeElement('p', undefined, t(`gloss.${id}.text` as TextKey)),
    makeElement('p', 'mais', t(`gloss.${id}.more` as TextKey)),
  );
  document.body.append(c);
  const r = botao.getBoundingClientRect();
  const largura = c.offsetWidth;
  const alto = c.offsetHeight;
  c.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - largura - 8))}px`;
  c.style.top = `${r.bottom + 6 + alto > window.innerHeight ? Math.max(8, r.top - 6 - alto) : r.bottom + 6}px`;
  botao.setAttribute('aria-expanded', 'true');
  box = c;
  opened = botao;
}

export function initGlossary(): void {
  document.addEventListener('click', (e) => {
    const alvo = e.target instanceof Element ? e.target : null;
    const botao = alvo?.closest<HTMLElement>('.gloss');
    if (botao) {
      if (botao === opened) close();
      else open(botao);
    } else if (!alvo?.closest('.gloss-caixa')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !opened) return;
    const botao = opened;
    close();
    botao.focus();
  });
  // the page scrolls under the box: closing is simpler than following
  document.addEventListener('scroll', () => box && close(), true);
  window.addEventListener('resize', close);

  observer = new MutationObserver((registros) => {
    for (const r of registros) {
      if (r.type === 'characterData') schedule(r.target);
      else for (const n of r.addedNodes) schedule(n);
    }
  });
  for (const raiz of document.querySelectorAll(ROOT)) {
    observer.observe(raiz, { childList: true, subtree: true, characterData: true });
    schedule(raiz);
  }
  onLanguageChange(() => {
    entries = undefined;
    close();
  });
}
