import type { Config } from '../shared/api';
import type { LanguagePreference } from '../core/i18n';
import { SCREEN_PREF_KEYS, type ScreenPrefs } from '../core/screenPrefs';
import { $ } from './ui';
import { setLanguage, setNotation, message, t, translateText } from './language';
import { tagName } from './tags';
import { analyzeRecent } from './games';

let current: Config | undefined;
let onConfigChange: (c: Config) => void = () => undefined;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

function showSaved(): void {
  const el = $('salvoAjustes');
  el.textContent = t('ui.saved');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.textContent = ''), 1800);
}

async function save(parcial: Partial<Config>): Promise<void> {
  current = await window.api.config.save(parcial);
  onConfigChange(current);
  fill(current);
  showSaved();
}

/** Names are separated by commas: a space between two names would make them a single name, so warn about it. */
function avisoNomes(): void {
  const v = $<HTMLInputElement>('ajNomes').value.trim();
  $('ajNomesAviso').hidden = !(v.includes(' ') && !v.includes(','));
}

function fill(c: Config): void {
  $<HTMLInputElement>('ajNomes').value = c.myNames.join(', ');
  avisoNomes();
  $<HTMLInputElement>('ajProf').value = String(c.depth);
  $<HTMLInputElement>('ajSimultaneas').value = String(c.parallelAnalyses);
  $<HTMLSelectElement>('ajMultipv').value = c.multipv === 1 ? '1' : '3';
  $<HTMLInputElement>('ajDestinos').checked = c.showDestinations;
  $<HTMLInputElement>('ajMinLances').value = String(c.minMovesImport);
  $<HTMLSelectElement>('ajIdioma').value = c.language;
  $<HTMLSelectElement>('ajNotacao').value = c.notation;
}

/** Reloads the engines list in the selector (call it whenever the page is opened). */
export async function refreshSettings(): Promise<void> {
  current = await window.api.config.get();
  fill(current);
  const { engines: motores } = await window.api.engines.list();
  const sel = $<HTMLSelectElement>('ajMotor');
  sel.replaceChildren(
    new Option(t('ui.settings.engine_auto'), ''),
    ...motores.map((m) => new Option(m.name, m.id)),
  );
  sel.value = motores.some((m) => m.id === current?.analysisEngineId) ? (current.analysisEngineId ?? '') : '';
}

/** The visual preferences stored in the browser (theme, board color, size...) to carry in the backup. */
function readScreenPrefs(): ScreenPrefs {
  const prefs: ScreenPrefs = {};
  for (const chave of SCREEN_PREF_KEYS) {
    try {
      const v = localStorage.getItem(chave);
      if (v !== null) prefs[chave] = v;
    } catch {
      // no storage: nothing to carry
    }
  }
  return prefs;
}

function bindComputerChange(aoMudar: (c: Config) => void, aoImportar: () => Promise<void>, aoRestaurarPrefs: () => void): void {
  const box = $('ajMoverResultado');
  const show = (texto: string, erro = false) => {
    box.hidden = false;
    box.classList.toggle('erro', erro);
    box.textContent = texto;
  };
  $('ajExportar').addEventListener('click', async () => {
    try {
      const r = await window.api.portability.exportar({ screenPrefs: readScreenPrefs(), title: t('ui.settings.move.save_title'), filter: t('ui.settings.move.filter') });
      if (r) show(t('ui.move.saved', { games: r.games, notes: r.withAnnotations, analyses: r.analyses }));
    } catch (e) {
      show(message(e), true);
    }
  });
  $('ajExportarPgn').addEventListener('click', async () => {
    const result = $('ajPgnResultado');
    try {
      const r = await window.api.exportAllPgn();
      if (!r) return;
      result.classList.remove('erro');
      result.textContent = t('ui.settings.pgn.done', { games: r.games, file: r.file });
    } catch (e) {
      result.classList.add('erro');
      result.textContent = message(e);
    }
    result.hidden = false;
  });
  $('ajRestaurar').addEventListener('click', async () => {
    try {
      const r = await window.api.portability.restaurar({ title: t('ui.settings.move.restore_title'), filter: t('ui.settings.move.filter') });
      if (!r) return;
      if ('error' in r) {
        show(t('ui.move.invalid'), true);
        return;
      }
      for (const [chave, valor] of Object.entries(r.screenPrefs)) {
        try {
          localStorage.setItem(chave, valor);
        } catch {
          // no storage: the visual preference only lasts until closing
        }
      }
      aoRestaurarPrefs();
      current = await window.api.config.get();
      setLanguage(current.language);
      setNotation(current.notation);
      aoMudar(current);
      fill(current);
      await aoImportar();
      show(t('ui.move.restored', { new: r.added, dup: r.duplicates, notes: r.annotations, analyses: r.analyses, labels: r.newTags.length }));
    } catch (e) {
      show(message(e), true);
    }
  });
}

/**
 * "Complementary data": today, the clock times from a Lichess export. Only the games that already exist are touched.
 */
function bindExtraData(): void {
  const box = $('ajRelogiosResultado');
  $('ajRelogios').addEventListener('click', async () => {
    const botao = $<HTMLButtonElement>('ajRelogios');
    botao.disabled = true;
    box.classList.remove('erro');
    try {
      const r = await window.api.extras.importarRelogios({ title: t('ui.settings.extras.title'), filter: t('ui.settings.extras.filter') });
      if (!r) return;
      const partes = [r.added > 0 ? t('ui.extras.clocks_new', { count: r.added }) : t('ui.extras.clocks_none')];
      if (r.alreadyHad) partes.push(t('ui.extras.clocks_already', { n: r.alreadyHad }));
      if (r.noGame) partes.push(t('ui.extras.clocks_missing', { n: r.noGame }));
      if (r.noClock) partes.push(t('ui.extras.clocks_noclock', { n: r.noClock }));
      box.hidden = false;
      box.textContent = partes.join(' ');
    } catch (e) {
      box.hidden = false;
      box.classList.add('erro');
      box.textContent = message(e);
    } finally {
      botao.disabled = false;
    }
  });
}

function bindExamples(aoImportar: () => Promise<void>): void {
  const box = $('ajExemplosResultado');
  const botao = $<HTMLButtonElement>('ajExemplos');
  botao.addEventListener('click', async () => {
    botao.disabled = true;
    box.classList.remove('erro');
    try {
      const r = await window.api.examples.carregar();
      box.hidden = false;
      if ('error' in r) {
        box.classList.add('erro');
        box.textContent = t('ui.settings.examples.missing');
        return;
      }
      box.textContent = r.added > 0 ? t('ui.settings.examples.done', { count: r.added }) : t('ui.settings.examples.already');
      await aoImportar();
    } catch (e) {
      box.hidden = false;
      box.classList.add('erro');
      box.textContent = message(e);
    } finally {
      botao.disabled = false;
    }
  });
}

export async function initSettings(aoMudar: (c: Config) => void, aoImportar: () => Promise<void>, aoRestaurarPrefs: () => void = () => undefined): Promise<void> {
  onConfigChange = aoMudar;
  bindComputerChange(aoMudar, aoImportar, aoRestaurarPrefs);
  bindExtraData();
  bindExamples(aoImportar);
  $('ajImportarChessLog').addEventListener('click', async () => {
    const box = $('ajChessLogResultado');
    const botao = $<HTMLButtonElement>('ajImportarChessLog');
    botao.disabled = true;
    box.hidden = false;
    box.classList.remove('erro');
    box.textContent = t('ui.chesslog.importing');
    try {
      const r = await window.api.chesslog.importar();
      if (!r) {
        box.hidden = true;
        return;
      }
      const linhas = [
        t('ui.chesslog.read', { games: r.games, new: r.added, dup: r.duplicates, failed: r.failures.length ? t('ui.chesslog.failed_suffix', { n: r.failures.length }) : '' }),
        t('ui.chesslog.notes', { labels: r.withTag, notes: r.withNotes, ttt: r.withTakeTakeTake, comments: r.withComments }),
      ];
      if (r.newTags.length) linhas.push(t('ui.chesslog.new_labels', { list: r.newTags.map(tagName).join(', ') }));
      if (r.addedNames.length) linhas.push(t('ui.chesslog.names_added', { list: r.addedNames.join(', ') }));
      const primeira = r.failures[0];
      if (primeira) linhas.push(t('ui.chesslog.first_problem', { n: primeira.index, reason: translateText(primeira.reason) }));
      box.textContent = linhas.join(' ');
      box.classList.toggle('erro', r.failures.length > 0 && r.added === 0 && r.duplicates === 0);
      current = await window.api.config.get();
      fill(current);
      aoMudar(current);
      await aoImportar();
    } catch (e) {
      box.classList.add('erro');
      box.textContent = t('ui.chesslog.failed', { reason: message(e) });
    } finally {
      botao.disabled = false;
    }
  });
  current = await window.api.config.get();
  setLanguage(current.language);
  setNotation(current.notation);
  aoMudar(current);
  fill(current);

  $('ajNotacao').addEventListener('change', () => {
    const escolha = $<HTMLSelectElement>('ajNotacao').value as LanguagePreference;
    setNotation(escolha);
    void save({ notation: escolha });
  });
  $('ajIdioma').addEventListener('change', () => {
    const escolha = $<HTMLSelectElement>('ajIdioma').value as LanguagePreference;
    setLanguage(escolha);
    void save({ language: escolha });
  });
  $('ajMinLances').addEventListener('change', () => {
    void save({ minMovesImport: Number($<HTMLInputElement>('ajMinLances').value) });
  });
  $('ajRecentes').addEventListener('click', () => {
    const msg = $('ajRecentesMsg');
    const quantas = Number($<HTMLInputElement>('ajRecentesN').value);
    const entraram = analyzeRecent(quantas, $<HTMLInputElement>('ajRecentesPerdas').checked, $<HTMLInputElement>('ajRecentesSemAval').checked);
    msg.hidden = entraram > 0;
    if (entraram === 0) msg.textContent = t('ui.settings.recent.none');
  });

  $('ajNomes').addEventListener('input', avisoNomes);
  $('ajNomes').addEventListener('change', () => {
    const nomes = $<HTMLInputElement>('ajNomes').value.split(',').map((n) => n.trim());
    void save({ myNames: nomes });
  });
  $('ajProf').addEventListener('change', () => {
    void save({ depth: Number($<HTMLInputElement>('ajProf').value) });
  });
  $('ajSimultaneas').addEventListener('change', () => {
    void save({ parallelAnalyses: Number($<HTMLInputElement>('ajSimultaneas').value) });
  });
  $('ajMultipv').addEventListener('change', () => {
    void save({ multipv: Number($<HTMLSelectElement>('ajMultipv').value) });
  });
  $('ajDestinos').addEventListener('change', () => {
    void save({ showDestinations: $<HTMLInputElement>('ajDestinos').checked });
  });
  $('ajMotor').addEventListener('change', () => {
    void save({ analysisEngineId: $<HTMLSelectElement>('ajMotor').value });
  });
}
