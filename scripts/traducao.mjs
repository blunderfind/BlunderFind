#!/usr/bin/env node
/**
 * Translation by spreadsheet, so a volunteer does not need to know code or GitHub.
 *
 *   node scripts/traducao.mjs export es            -> translations/es.csv   (open it in Excel, LibreOffice, Google Sheets)
 *   node scripts/traducao.mjs import es file.csv   -> updates src/core/textos/es.ts
 *   node scripts/traducao.mjs status               -> how much of each language is translated
 *
 * The CSV has 3 columns: key ; English ; translation. Only the translation column is filled in. Sentences that need
 * grammar (gender/plural, written as code) are not in the spreadsheet: the maintainer writes them.
 *
 * The file that comes back is untrusted input. An import only accepts a row when its {gaps} and its <tags> are exactly
 * the English ones, and it writes the text as an escaped string literal, never as code.
 */
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXTOS = join(RAIZ, 'src', 'core', 'textos');
const SEP = ';';

/** Loads the dictionaries by compiling the TypeScript files to a temporary module. */
async function carregar(codigos) {
  const entrada = ['en', ...codigos.filter((c) => c !== 'en' && existsSync(join(TEXTOS, `${c}.ts`)))]
    .map((c) => `export { ${c} } from './src/core/textos/${c}';`)
    .join('\n');
  const saida = join(RAIZ, 'out', `traducao-${process.pid}.mjs`);
  mkdirSync(dirname(saida), { recursive: true });
  await build({ stdin: { contents: entrada, resolveDir: RAIZ, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: saida, logLevel: 'error' });
  try {
    return await import(pathToFileURL(saida).href);
  } finally {
    rmSync(saida, { force: true }); // a temporary file must never end up inside the package
  }
}

const lacunas = (s) => [...new Set([...s.matchAll(/\{(\w+)(?::\d)?\}/g)].map((m) => m[1]))].sort().join(',');
const marcas = (s) => (s.match(/<[^>]*>/g) ?? []).sort().join('');

function csvLinha(campos) {
  return campos.map((c) => (/[;"\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(SEP);
}

/** Reads a CSV with quotes and line breaks inside fields; the separator is ; or , (decided by the first line). */
function lerCsv(texto) {
  const t = texto.replace(/^﻿/, '');
  const primeira = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = (primeira.match(/;/g) ?? []).length >= (primeira.match(/,/g) ?? []).length ? ';' : ',';
  const linhas = [];
  let linha = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') (campo += '"'), i++;
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) (linha.push(campo), (campo = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) (linha.push(campo), linhas.push(linha));
  return linhas.filter((l) => l.some((x) => x !== ''));
}

const literal = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '').replace(/\n/g, '\\n')}'`;
const codigoValido = (c) => /^[a-z]{2,3}$/.test(c ?? '');

async function exportar(codigo) {
  const mod = await carregar([codigo]);
  const en = mod.en;
  const alvo = mod[codigo] ?? {};
  const linhas = [csvLinha(['key', 'English', codigo])];
  let feitas = 0;
  let total = 0;
  for (const [k, v] of Object.entries(en)) {
    if (typeof v !== 'string' || typeof alvo[k] === 'function') continue; // sentences written as code are not in the sheet
    total++;
    const t = typeof alvo[k] === 'string' ? alvo[k] : '';
    if (t) feitas++;
    linhas.push(csvLinha([k, v, t]));
  }
  mkdirSync(join(RAIZ, 'translations'), { recursive: true });
  const arq = join(RAIZ, 'translations', `${codigo}.csv`);
  writeFileSync(arq, '﻿' + linhas.join('\r\n') + '\r\n', 'utf8');
  console.log(`${arq}\n${feitas} of ${total} texts translated. Fill the "${codigo}" column; keep every {gap} and <tag> as in English.`);
}

async function importar(codigo, arquivo) {
  if (!codigoValido(codigo) || !arquivo) throw new Error('use: import <code> <file.csv>');
  const mod = await carregar([codigo]);
  const en = mod.en;
  const linhas = lerCsv(readFileSync(arquivo, 'utf8'));
  const cab = linhas.shift() ?? [];
  if ((cab[0] ?? '').trim() !== 'key' || cab.length < 3) throw new Error('the first line must be: key;English;<language>');
  const aceitas = new Map();
  const recusadas = [];
  for (const [k, , t = ''] of linhas) {
    const chave = (k ?? '').trim();
    const limpo = t.replace(/\r/g, '').trim();
    if (!limpo) continue;
    const base = en[chave];
    // the spaces at the ends belong to the sentence (it is glued to other texts): they are copied from English
    const texto = typeof base === 'string' ? (/^\s*/.exec(base)?.[0] ?? '') + limpo + (/\s*$/.exec(base)?.[0] ?? '') : limpo;
    if (typeof base !== 'string') (recusadas.push(`${chave}: unknown key, or a sentence that is not in the spreadsheet`), 0);
    else if (lacunas(base) !== lacunas(texto)) recusadas.push(`${chave}: the {gaps} differ from English (${lacunas(base) || 'none'})`);
    else if (marcas(base) !== marcas(texto)) recusadas.push(`${chave}: the <tags> differ from English`);
    else if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(texto)) recusadas.push(`${chave}: control characters`);
    else aceitas.set(chave, texto);
  }
  const arqTs = join(TEXTOS, `${codigo}.ts`);
  let fonte;
  if (existsSync(arqTs)) fonte = readFileSync(arqTs, 'utf8');
  else
    fonte =
      `import type { Message } from '../i18n';\nimport type { en } from './en';\n\n` +
      `/** ${codigo}: made from a spreadsheet. A key not listed here falls back to English. */\n` +
      `export const ${codigo}: Partial<Record<keyof typeof en, Message>> = {\n};\n`;
  const crlf = fonte.includes('\r\n');
  fonte = fonte.replace(/\r\n/g, '\n');
  let alteradas = 0;
  let novas = 0;
  for (const [k, texto] of aceitas) {
    const padrao = new RegExp(`^(\\s*)'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}': '(?:[^'\\\\\\n]|\\\\.)*',$`, 'm');
    if (padrao.test(fonte)) {
      const nova = fonte.replace(padrao, (_, e) => `${e}'${k}': ${literal(texto)},`);
      if (nova !== fonte) alteradas++;
      fonte = nova;
    } else if (!new RegExp(`^\\s*'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':`, 'm').test(fonte)) {
      fonte = fonte.replace(/\n\};\s*$/, `\n  '${k}': ${literal(texto)},\n};\n`);
      novas++;
    } else recusadas.push(`${k}: written as code in the language file; the maintainer edits it`);
  }
  writeFileSync(arqTs, crlf ? fonte.replace(/\n/g, '\r\n') : fonte, 'utf8');
  console.log(`${arqTs}\n${aceitas.size} accepted (${alteradas} changed, ${novas} new), ${recusadas.length} refused.`);
  for (const r of recusadas.slice(0, 40)) console.log('  refused ->', r);
  if (recusadas.length > 40) console.log(`  … and ${recusadas.length - 40} more`);
  if (novas) console.log(`New language? Register "${codigo}" in src/core/i18n.ts (LANGUAGES, DICTIONARIES, LOCAL) and in the settings selector.`);
}

async function estado() {
  const codigos = readdirSync(TEXTOS).filter((f) => /^[a-z]{2,3}\.ts$/.test(f)).map((f) => f.slice(0, -3));
  const mod = await carregar(codigos);
  const chaves = Object.keys(mod.en);
  for (const c of codigos) {
    const feitas = chaves.filter((k) => mod[c][k] !== undefined).length;
    console.log(`${c}: ${Math.round((100 * feitas) / chaves.length)}% (${feitas} of ${chaves.length})`);
  }
}

const [, , cmd, a, b] = process.argv;
try {
  if (cmd === 'export' && codigoValido(a)) await exportar(a);
  else if (cmd === 'import') await importar(a, b);
  else if (cmd === 'status') await estado();
  else console.log('use: export <code> | import <code> <file.csv> | status');
} catch (e) {
  console.error('Error:', e instanceof Error ? e.message : e);
  process.exit(1);
}
