import type { TextKey } from '../core/i18n';
import type { EnginesState, EngineConfig, SearchResult, TestResult } from '../shared/api';
import { onLanguageChange, message, t, translateText } from './language';
import { $, cell, decimal } from './ui';

function familyName(familia: string): string {
  const chave = `ui.engines.family.${familia}` as TextKey;
  return ['stockfish', 'lc0', 'maia', 'patricia', 'uci'].includes(familia) ? t(chave) : familia;
}

function describeTest(r: TestResult): string {
  if (!r.ok) return t('ui.engines.test.failed', { reason: translateText(r.error) });
  let nota = '';
  if (r.mate !== undefined) nota = t('ui.engines.test.mate_note', { n: Math.abs(r.mate) });
  else if (r.cp !== undefined) nota = ` (${r.cp >= 0 ? '+' : '−'}${decimal(Math.abs(r.cp) / 100, 2)})`;
  const tempo = r.ms >= 1000 ? `${decimal(r.ms / 1000)} s` : `${r.ms} ms`;
  return t('ui.engines.test.ok', { move: r.san ?? r.best, note: nota, time: tempo });
}

function engineRow(m: EngineConfig): HTMLTableRowElement {
  const tr = document.createElement('tr');
  const file = m.exe.split(/[\\/]/).pop() ?? m.exe;
  const resultado = cell('', 'resultado');

  const testar = document.createElement('button');
  testar.type = 'button';
  testar.textContent = t('ui.engines.test');
  testar.addEventListener('click', () => {
    testar.disabled = true;
    resultado.className = 'resultado';
    resultado.textContent = t('ui.engines.testing');
    void window.api.engines.testar(m.id).then((r) => {
      resultado.textContent = describeTest(r);
      resultado.className = `resultado ${r.ok ? 'ok' : 'erro'}`;
      testar.disabled = false;
    });
  });

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = t('ui.engines.remove');
  remove.addEventListener('click', () => {
    void window.api.engines.remove(m.id).then(updateEngines);
  });

  const acoes = document.createElement('td');
  acoes.className = 'acoes-linha';
  acoes.append(testar, remove);
  tr.append(
    cell(m.name),
    cell(familyName(m.family)),
    cell(file),
    cell(String(m.optionCount), 'num'),
    resultado,
    acoes,
  );
  return tr;
}

let lastState: EnginesState | undefined;

function drawEngines(estado: EnginesState): void {
  lastState = estado;
  $('totalMotores').textContent = String(estado.engines.length);
  $('pastaMotores').textContent = estado.folder ? t('ui.engines.folder', { path: estado.folder }) : t('ui.engines.no_folder');
  const tabela = $<HTMLTableElement>('tabelaMotores');
  tabela.hidden = estado.engines.length === 0;
  tabela.tBodies[0]?.replaceChildren(...estado.engines.map(engineRow));
}

async function updateEngines(): Promise<void> {
  drawEngines(await window.api.engines.list());
}

function enginesNotice(texto: string, erro = false): void {
  const el = $('avisoMotores');
  el.textContent = texto;
  el.classList.toggle('erro', erro);
  el.hidden = false;
}

function searchSummary(r: SearchResult): void {
  const partes = [t('ui.engines.found', { count: r.engines.length })];
  const primeiro = r.ignored[0];
  if (primeiro) {
    partes.push(
      t('ui.engines.ignored_detail', {
        summary: t('ui.engines.ignored', { count: r.ignored.length }),
        path: primeiro.path,
        reason: translateText(primeiro.reason),
      }),
    );
  }
  enginesNotice(`${partes.join('. ')}.`, r.engines.length === 0);
}

/** Runs an engine search with the buttons disabled while the processes are tested. */
async function withSearch(acao: () => Promise<SearchResult | null>): Promise<void> {
  const botoes = ['btnPastaMotores', 'btnBuscarMotores', 'btnAddMotor'].map((id) => $<HTMLButtonElement>(id));
  botoes.forEach((b) => (b.disabled = true));
  enginesNotice(t('ui.engines.searching'));
  try {
    const r = await acao();
    if (r) searchSummary(r);
    else $('avisoMotores').hidden = true;
  } catch (e) {
    enginesNotice(e instanceof Error ? message(e) : t('ui.engines.search_error'), true);
  } finally {
    botoes.forEach((b) => (b.disabled = false));
    await updateEngines();
  }
}

export function initEngines(): void {
  $('btnPastaMotores').addEventListener('click', () => void withSearch(() => window.api.engines.escolherPasta()));
  $('btnBuscarMotores').addEventListener('click', () => void withSearch(() => window.api.engines.procurarDeNovo()));
  $('btnAddMotor').addEventListener('click', () => void withSearch(() => window.api.engines.add()));
  // changing the language redoes the table (family names, buttons, folder path)
  onLanguageChange(() => {
    if (lastState) drawEngines(lastState);
  });
  void updateEngines();
}
