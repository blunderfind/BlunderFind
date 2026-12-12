/**
 * Builds the PORTABLE version of BlunderFind for Windows: a folder with the program ready to use, with nothing to
 * install. Usage:  node package.mjs   (result in release/BlunderFind-portable)
 *
 * The folder is the Electron runtime with the app in resources/app, plus a "portable.txt" file, which makes the
 * program keep its data in the "data" folder next to it.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import './build.mjs'; // compila o app (out/)

const raiz = resolve('.');
const destino = join(raiz, 'release', 'BlunderFind-portable');
if (!destino.startsWith(join(raiz, 'release') + sep)) throw new Error('destino inesperado: ' + destino);

const electron = join(raiz, 'node_modules', 'electron', 'dist');
if (!existsSync(join(electron, 'electron.exe'))) {
  throw new Error('Electron não encontrado. Rode: node node_modules/electron/install.js');
}

// Chromium languages: the app only needs Portuguese and English (the rest is ~45 MB)
const IDIOMAS = new Set(['en-US.pak', 'pt-BR.pak', 'pt-PT.pak']);

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
cpSync(electron, destino, {
  recursive: true,
  filter: (origem) => {
    const nome = basename(origem);
    if (origem.includes(`${sep}locales${sep}`) && nome.endsWith('.pak')) return IDIOMAS.has(nome);
    return nome !== 'default_app.asar'; // Electron's default screen is not needed
  },
});

renameSync(join(destino, 'electron.exe'), join(destino, 'BlunderFind.exe'));

// the app itself: only the already compiled code (the libraries go inside it)
const app = join(destino, 'resources', 'app');
mkdirSync(app, { recursive: true });
const pacote = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
writeFileSync(
  join(app, 'package.json'),
  JSON.stringify({ name: pacote.name, version: pacote.version, main: 'out/main.js', license: pacote.license }, null, 2),
);
cpSync(join(raiz, 'out'), join(app, 'out'), { recursive: true, filter: (o) => !o.endsWith('.map') });

writeFileSync(
  join(destino, 'portable.txt'),
  [
    'BlunderFind - portable version',
    '',
    'This file makes the program keep your games, analyses and settings in the "data" folder next to it.',
    'To carry BlunderFind with your data (on a USB stick, for example), copy this whole folder.',
    'To use the default Windows data folder instead, delete this file.',
    '',
    'The engines (Stockfish, Maia, Lc0...) are not included: in "Engines", choose the folder where they are.',
    '',
  ].join('\r\n'),
);
for (const arquivo of ['LICENSE', 'README.md', 'PRIVACY.md', 'SOURCE.txt']) if (existsSync(join(raiz, arquivo))) cpSync(join(raiz, arquivo), join(destino, arquivo));
// the user manual also sits beside the program, to be read before opening it
for (const pdf of ['Manual-BlunderFind-pt-BR.pdf', 'BlunderFind-User-Manual-en.pdf']) cpSync(join(raiz, 'docs', 'manual', pdf), join(destino, pdf));

const tamanho = (pasta) => {
  let total = 0;
  for (const e of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, e.name);
    total += e.isDirectory() ? tamanho(caminho) : statSync(caminho).size;
  }
  return total;
};
console.log(`Pronto: ${destino}`);
console.log(`Tamanho descompactado: ${(tamanho(destino) / 1024 / 1024).toFixed(1)} MB`);
