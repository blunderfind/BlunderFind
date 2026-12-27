import { count, monthsOfFile, pacesOfFile, defaultPaces, controlLabel, correspondenceDays, NO_PACE, type PreviewFilter } from '../core/preview';
import type { ImportPreview } from '../shared/api';
import { chosenLanguage, t } from './language';
import { $, makeElement } from './ui';

const paceLabel = (controle: string): string => {
  if (controle === NO_PACE) return t('ui.preview.no_pace');
  const dias = correspondenceDays(controle);
  if (dias !== undefined) return t(dias === 1 ? 'ui.preview.correspondence_day' : 'ui.preview.correspondence_days', { n: dias });
  return controlLabel(controle) ?? (/^\d+\/\d+$/.test(controle) ? t('ui.preview.correspondence') : controle);
};

const monthLabel = (mes: string): string => {
  const [ano, m] = mes.split('-').map(Number);
  return new Date(ano ?? 2000, (m ?? 1) - 1, 1).toLocaleDateString(chosenLanguage(), { month: 'short', year: 'numeric' });
};

/**
 * The choices screen before importing. The numbers change on the spot, at every click; only what the screen shows
 * gets in. `estimar` returns the analysis time for N positions (undefined while there is no measurement on this
 * computer). Returns the chosen filter, or null if the user gave up.
 */
export function pickInPreview(
  previa: ImportPreview,
  estimar: (posicoes: number) => string | undefined,
  modo: 'importar' | 'aprofundar' = 'importar',
  comoEstudo = false,
): Promise<PreviewFilter | null> {
  const dlg = $<HTMLDialogElement>('dlgPrevia');
  const aprofundar = modo === 'aprofundar';
  // the same screen serves both uses; the texts change, and the explanation always stays in view for those who are
  // starting
  $('previaTitulo').textContent = t(aprofundar ? 'ui.deepen.title' : 'ui.preview.title');
  $('previaExplica').textContent = t(aprofundar ? 'ui.deepen.explain' : 'ui.preview.explain');
  $('btnPreviaImportar').textContent = t(aprofundar ? 'ui.deepen.button' : 'ui.dialog.import');
  const { records: registros } = previa;
  const meses = monthsOfFile(registros);
  const padrao = new Set(defaultPaces(registros));

  const boxes = new Map<string, HTMLInputElement>();
  const contagens = new Map<string, HTMLElement>();
  const ritmos = $('previaRitmos');
  ritmos.replaceChildren();
  // "from" and "to" start open (first and last month of the file) and only become a filter when the user changes
  // them: games without a date must not disappear just because they did not touch the period
  const filtroAtual = (): PreviewFilter => {
    const de = $<HTMLSelectElement>('previaDe').value;
    const ate = $<HTMLSelectElement>('previaAte').value;
    return {
      timeControls: [...boxes].filter(([, box]) => box.checked).map(([c]) => c),
      minMoves: Math.max(0, Math.min(60, Math.floor(Number($<HTMLInputElement>('previaMin').value) || 0))),
      from: de && de !== meses[0] ? de : undefined,
      until: ate && ate !== meses[meses.length - 1] ? ate : undefined,
    };
  };

  for (const { timeControl: controle } of pacesOfFile(registros, {})) {
    const box = makeElement('input');
    box.type = 'checkbox';
    box.checked = padrao.has(controle);
    const n = makeElement('span', 'n');
    const rotulo = makeElement('label', 'previa-ritmo');
    rotulo.append(box, makeElement('span', undefined, paceLabel(controle)), n);
    ritmos.append(rotulo);
    boxes.set(controle, box);
    contagens.set(controle, n);
    box.addEventListener('change', atualizar);
  }

  for (const id of ['previaDe', 'previaAte']) {
    const sel = $<HTMLSelectElement>(id);
    sel.replaceChildren(...meses.map((m) => Object.assign(document.createElement('option'), { value: m, textContent: monthLabel(m) })));
    sel.value = (id === 'previaDe' ? meses[0] : meses[meses.length - 1]) ?? '';
  }
  $<HTMLInputElement>('previaMin').value = String(previa.minMoves);

  const estudo = $<HTMLInputElement>('previaEstudo');
  estudo.checked = !aprofundar && comoEstudo;
  $('previaEstudoLinha').hidden = aprofundar;
  estudo.onchange = atualizar;

  function atualizar(): void {
    const f = filtroAtual();
    for (const { timeControl: controle, games: partidas } of pacesOfFile(registros, f)) {
      const el = contagens.get(controle);
      if (el) el.textContent = String(partidas);
    }
    const c = count(registros, f);
    const eta = c.enter > 0 ? estimar(c.positions) : undefined;
    const tempo = eta ? ` ${t('ui.preview.eta', { eta })}` : '';
    if (aprofundar) {
      $('previaResumo').textContent = t('ui.deepen.summary', { count: registros.length });
      $('previaTotal').textContent = c.enter === 0 ? t('ui.deepen.total_none') : t('ui.deepen.total', { count: c.enter });
      $('previaDetalhe').textContent = t('ui.deepen.detail', { out: c.filteredOut + c.tooShort }) + tempo;
    } else {
      $('previaResumo').textContent = t('ui.preview.summary', { count: registros.length, known: c.exist });
      $('previaTotal').textContent = c.enter === 0 ? t('ui.preview.total_none') : t('ui.preview.total', { count: c.enter });
      $('previaDetalhe').textContent = t('ui.preview.detail', { short: c.tooShort, out: c.filteredOut, clock: c.withClock }) + tempo;
    }
    if (estudo.checked) {
      $('previaTotal').textContent = t('ui.study.as_total');
      $('previaDetalhe').textContent = '';
    }
    $<HTMLButtonElement>('btnPreviaImportar').disabled = c.enter === 0 && !estudo.checked;
  }
  for (const id of ['previaMin', 'previaDe', 'previaAte']) $(id).addEventListener('input', atualizar);
  atualizar();

  return new Promise((resolver) => {
    dlg.addEventListener(
      'close',
      () => {
        resolver(dlg.returnValue === 'importar' ? filtroAtual() : null);
      },
      { once: true },
    );
    dlg.returnValue = '';
    dlg.showModal();
  });
}
