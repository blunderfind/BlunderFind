import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mdToHtml } from './scripts/md-to-html.mjs';

mkdirSync('out/renderer', { recursive: true });

const comum = { bundle: true, sourcemap: true, logLevel: 'info' };

await build({
  ...comum,
  entryPoints: ['src/main/main.ts'],
  outfile: 'out/main.js',
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron'],
});

// the helpers that compute the profile on the other cores
await build({
  ...comum,
  entryPoints: ['src/main/profileWorker.ts'],
  outfile: 'out/profileWorker.js',
  platform: 'node',
  format: 'cjs',
  target: 'node20',
});

await build({
  ...comum,
  entryPoints: ['src/main/preload.ts'],
  outfile: 'out/preload.js',
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron'],
});

await build({
  ...comum,
  entryPoints: ['src/renderer/renderer.ts'],
  outfile: 'out/renderer/renderer.js',
  platform: 'browser',
  format: 'iife',
  target: 'chrome120',
});

cpSync('src/renderer/index.html', 'out/renderer/index.html');
cpSync('src/renderer/style.css', 'out/renderer/style.css');
cpSync('assets/icone.png', 'out/icone.png');
cpSync('assets/capivara.svg', 'out/renderer/capivara.svg'); // the mascot of the empty states
if (existsSync('assets/exemplos.blunderfind')) cpSync('assets/exemplos.blunderfind', 'out/exemplos.blunderfind'); // example games
// the discoveries guide becomes one HTML page per language, which the app opens in the browser (manual.pt.html and
// manual.en.html)
writeFileSync(
  'out/manual.pt.html',
  mdToHtml(readFileSync('docs/discoveries-guide.pt-BR.md', 'utf8'), 'Manual das descobertas — BlunderFind', 'pt-BR'),
  'utf8',
);
writeFileSync(
  'out/manual.en.html',
  mdToHtml(readFileSync('docs/discoveries-guide.md', 'utf8'), 'Discoveries guide — BlunderFind', 'en'),
  'utf8',
);
const cg = 'node_modules/@lichess-org/chessground/assets';
cpSync(`${cg}/chessground.base.css`, 'out/renderer/chessground.base.css');
cpSync(`${cg}/chessground.cburnett.css`, 'out/renderer/chessground.cburnett.css');

// the user manual (PDF), opened from Settings
for (const nome of ['Manual-BlunderFind-pt-BR.pdf', 'BlunderFind-User-Manual-en.pdf']) cpSync(`docs/manual/${nome}`, `out/${nome}`);
