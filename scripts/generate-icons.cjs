/**
 * Generates the program's icons (assets/icone.png and assets/icone.ico) from the capybara drawing
 * (assets/capivara.svg). It uses Electron itself to draw the SVG, so nothing needs to be installed:
 * npx electron scripts/gerar-icones.cjs
 */
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const RAIZ = join(__dirname, '..');
const TAMANHOS_ICO = [16, 24, 32, 48, 64, 128, 256];
const BASE = 512;

/** An .ico with several PNG images (the format accepts PNG inside since Windows Vista). */
function montarIco(imagens) {
  const cabecalho = Buffer.alloc(6);
  cabecalho.writeUInt16LE(0, 0); // reservado
  cabecalho.writeUInt16LE(1, 2); // type: icon
  cabecalho.writeUInt16LE(imagens.length, 4);
  const entradas = Buffer.alloc(16 * imagens.length);
  let deslocamento = 6 + entradas.length;
  imagens.forEach(({ n, png }, i) => {
    const o = i * 16;
    entradas.writeUInt8(n >= 256 ? 0 : n, o); // largura (0 = 256)
    entradas.writeUInt8(n >= 256 ? 0 : n, o + 1); // altura
    entradas.writeUInt8(0, o + 2); // colors in the palette
    entradas.writeUInt8(0, o + 3);
    entradas.writeUInt16LE(1, o + 4); // planos
    entradas.writeUInt16LE(32, o + 6); // bits per pixel
    entradas.writeUInt32LE(png.length, o + 8);
    entradas.writeUInt32LE(deslocamento, o + 12);
    deslocamento += png.length;
  });
  return Buffer.concat([cabecalho, entradas, ...imagens.map((i) => i.png)]);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  try {
    const svg = readFileSync(join(RAIZ, 'assets', 'capivara.svg'), 'utf8');
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block;width:${BASE}px;height:${BASE}px}</style>${svg}`;
    const janela = new BrowserWindow({
      show: false, width: BASE, height: BASE, useContentSize: true, frame: false, transparent: true,
      webPreferences: { offscreen: true },
    });
    await janela.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await new Promise((ok) => setTimeout(ok, 600));
    await janela.webContents.capturePage(); // the first capture of a hidden window comes out late; discard it
    await new Promise((ok) => setTimeout(ok, 300));
    const grande = await janela.webContents.capturePage();
    const tamanho = grande.getSize();
    console.log(`captura: ${tamanho.width}x${tamanho.height}`);

    const redimensionar = (n) => grande.resize({ width: n, height: n, quality: 'best' });
    writeFileSync(join(RAIZ, 'assets', 'icone.png'), redimensionar(BASE).toPNG());
    const imagens = TAMANHOS_ICO.map((n) => ({ n, png: redimensionar(n).toPNG() }));
    writeFileSync(join(RAIZ, 'assets', 'icone.ico'), montarIco(imagens));

    // the icon's corner must be transparent (rounded corners), otherwise the capture came out with a background
    const canto = redimensionar(64).toBitmap();
    console.log(`alfa do canto superior esquerdo: ${canto[3]} (0 = transparente)`);
    console.log(`gerado: assets/icone.png (${BASE}x${BASE}) e assets/icone.ico (${TAMANHOS_ICO.join(', ')})`);
  } catch (e) {
    console.error('falhou:', e);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
