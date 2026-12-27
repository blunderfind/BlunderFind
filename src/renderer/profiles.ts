import type { ProfilesView } from '../core/profiles';
import { message, t } from './language';
import { $, makeElement } from './ui';

/**
 * Profiles: the selector above the list of games and the dialog to create, rename and delete them. A change of profile
 * reloads the screen, so everything (list, charts, notes) is read again from the new profile.
 */

// the main profile is shown in the language of the screen until its owner gives it a name ('Main' is the stored default)
const displayName = (id: string, name: string): string => (id === 'main' && name === 'Main' ? t('ui.profiles.main') : name);

function showMessage(texto: string, erro = true): void {
  const el = $('msgPerfis');
  el.textContent = texto;
  el.classList.toggle('erro', erro);
  el.hidden = texto === '';
}

async function run(acao: () => Promise<ProfilesView>, recarregar: boolean): Promise<void> {
  try {
    const v = await acao();
    if (recarregar) {
      location.reload();
      return;
    }
    fillSelector(v);
    fillList(v);
  } catch (e) {
    showMessage(e instanceof Error ? message(e) : t('ui.error.unknown'));
    void window.api.profiles.state().then(fillSelector);
  }
}

function fillSelector(v: ProfilesView): void {
  const sel = $<HTMLSelectElement>('selPerfil');
  sel.replaceChildren(
    ...v.profiles.map((p) => Object.assign(document.createElement('option'), { value: p.id, textContent: `${displayName(p.id, p.name)} (${p.games})`, selected: p.id === v.current })),
  );
}

function fillList(v: ProfilesView): void {
  $('listaPerfis').replaceChildren(
    ...v.profiles.map((p) => {
      const li = makeElement('li', p.id === v.current ? 'atual' : undefined);
      li.append(makeElement('span', 'nome-perfil', displayName(p.id, p.name)), makeElement('span', 'contagem', t('ui.profiles.games', { count: p.games })));
      {
        const renomear = makeElement('button', undefined, t('ui.profiles.rename'));
        renomear.type = 'button';
        renomear.addEventListener('click', () => {
          const campo = makeElement('input');
          campo.type = 'text';
          campo.maxLength = 40;
          campo.value = displayName(p.id, p.name);
          campo.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') void run(() => window.api.profiles.rename(p.id, campo.value), false);
            if (ev.key === 'Escape') fillList(v);
          });
          li.replaceChildren(campo);
          campo.focus();
        });
        const apagar = makeElement('button', 'perigo', t('ui.profiles.delete'));
        apagar.type = 'button';
        let pedido = false;
        apagar.addEventListener('click', () => {
          if (!pedido) {
            pedido = true;
            apagar.textContent = t('ui.profiles.delete_sure', { count: p.games });
            return;
          }
          void run(() => window.api.profiles.remove(p.id), p.id === v.current);
        });
        li.append(renomear);
        if (p.id !== 'main') li.append(apagar);
      }
      return li;
    }),
  );
}

/** Redraws the counts in the selector (after an import, for example). */
export function refreshProfiles(): void {
  void window.api.profiles.state().then(fillSelector);
}

export function initProfiles(): void {
  void window.api.profiles.state().then(fillSelector);
  $('selPerfil').addEventListener('change', () => {
    void run(() => window.api.profiles.switchTo($<HTMLSelectElement>('selPerfil').value), true);
  });
  $('btnPerfis').addEventListener('click', () => {
    showMessage('');
    void window.api.profiles.state().then(fillList);
    $<HTMLDialogElement>('dlgPerfis').showModal();
  });
  const criar = (): void => {
    const campo = $<HTMLInputElement>('novoPerfil');
    const nome = campo.value.trim();
    if (!nome) return;
    void run(() => window.api.profiles.create(nome), true);
  };
  $('btnCriarPerfil').addEventListener('click', criar);
  $('novoPerfil').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      criar();
    }
  });
}
