/** The About window: version, fixed project links and a "check for updates" that only runs when the user clicks. */
import { $ } from './ui';
import { t } from './language';

export function initAbout(): void {
  const dlg = $<HTMLDialogElement>('dlgSobre');
  const resultado = $('sobreResultado');
  const btnProcurar = $<HTMLButtonElement>('btnProcurarAtualizacao');
  const btnDownload = $<HTMLButtonElement>('btnAbrirDownload');
  let versao = '';

  const mostrar = (texto: string, erro = false): void => {
    resultado.textContent = texto;
    resultado.hidden = texto === '';
    resultado.classList.toggle('erro', erro);
  };

  const abrir = (chave: 'releases' | 'site' | 'issues'): void => {
    void window.api.about.openLink(chave).then((erro) => {
      if (erro) mostrar(t('ui.about.open_failed'), true);
    });
  };

  const pintarVersao = (): void => {
    $('sobreVersao').textContent = versao ? t('ui.about.version', { v: versao }) : '';
  };

  $('btnSobre').addEventListener('click', () => {
    mostrar('');
    btnDownload.hidden = true;
    void window.api.about.version().then((v) => {
      versao = v;
      pintarVersao();
    });
    dlg.showModal();
  });

  btnProcurar.addEventListener('click', () => {
    btnProcurar.disabled = true;
    btnDownload.hidden = true;
    mostrar(t('ui.about.checking'));
    void window.api.about
      .checkUpdate()
      .then((r) => {
        if (r.status === 'newer') {
          mostrar(t('ui.about.newer', { v: r.latest }));
          btnDownload.hidden = false;
        } else if (r.status === 'current') {
          mostrar(t('ui.about.current', { v: r.latest }));
        } else {
          mostrar(t('ui.about.error'), true);
          btnDownload.hidden = false; // the user can look at the page by hand
        }
      })
      .catch(() => {
        mostrar(t('ui.about.error'), true);
        btnDownload.hidden = false;
      })
      .finally(() => {
        btnProcurar.disabled = false;
      });
  });

  btnDownload.addEventListener('click', () => abrir('releases'));
  $('btnSobreSite').addEventListener('click', () => abrir('site'));
  $('btnSobreIssues').addEventListener('click', () => abrir('issues'));
}
