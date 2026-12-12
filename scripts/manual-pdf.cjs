// Turns the user manual (docs/manual.<language>.src.html) into the PDFs shipped with the program, with page numbers.
// Usage:  node_modules/electron/dist/electron.exe scripts/manual-pdf.cjs
const { app, BrowserWindow } = require('electron');
const { writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const raiz = join(__dirname, '..');
const MANUAIS = [
  { origem: 'manual.pt-BR.src.html', saida: 'Manual-BlunderFind-pt-BR.pdf', titulo: 'BlunderFind — Manual do Usuário', pagina: 'Página', de: 'de' },
  { origem: 'manual.en.src.html', saida: 'BlunderFind-User-Manual-en.pdf', titulo: 'BlunderFind — User Manual', pagina: 'Page', de: 'of' },
];
const rodape = (m) =>
  `<div style="width:100%;font-size:8px;color:#6b6a65;font-family:Segoe UI,Arial;padding:0 16mm;display:flex;justify-content:space-between"><span>${m.titulo}</span><span>${m.pagina} <span class="pageNumber"></span> ${m.de} <span class="totalPages"></span></span></div>`;

app.setPath('userData', join(app.getPath('temp'), 'blunderfind-manual'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  for (const m of MANUAIS) {
  await w.loadFile(join(raiz, 'docs', m.origem));
  const pdf = await w.webContents.printToPDF({
    pageSize: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: rodape(m),
    margins: { top: 0.65, bottom: 0.7, left: 0.65, right: 0.65 },
    generateDocumentOutline: true,
  });
  mkdirSync(join(raiz, 'docs', 'manual'), { recursive: true });
  writeFileSync(join(raiz, 'docs', 'manual', m.saida), pdf);
  console.log('PDF:', m.saida, Math.round(pdf.length / 1024), 'KB');
  }
  app.quit();
});
