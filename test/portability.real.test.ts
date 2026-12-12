import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AnalysisStore } from '../src/core/analysis';
import { AnnotationStore } from '../src/core/annotations';
import { ConfigFile } from '../src/core/config';
import { importChessLog } from '../src/core/chesslog';
import { Library } from '../src/core/library';
import { applyBundle, createBundle, readBundle, serialize } from '../src/core/portability';

/**
 * With the real data: imports a ChessLog backup, makes the "change computer" backup and restores it on an empty
 * machine. It only runs if you point to the file:  BLUNDERFIND_BACKUP=C:\...\chesslog-backup-2026-10-30.json npm test
 */
const arquivo = process.env['BLUNDERFIND_BACKUP'];

function computador() {
  const folder = mkdtempSync(join(tmpdir(), 'bf-real-'));
  return {
    folder: folder,
    biblioteca: new Library(join(folder, 'biblioteca.json')),
    annotations: new AnnotationStore(join(folder, 'anotacoes.json')),
    analyses: new AnalysisStore(join(folder, 'analises')),
    config: new ConfigFile(join(folder, 'config.json')),
  };
}

describe.skipIf(!arquivo)('mudar de computador com dados reais', () => {
  it('leva as partidas e anotações do ChessLog para uma máquina vazia', async () => {
    const a = computador();
    importChessLog(readFileSync(arquivo!, 'utf8'), a.biblioteca, a.annotations, a.config);
    const antes = a.biblioteca.size;
    expect(antes).toBeGreaterThan(100);

    const t0 = Date.now();
    const bytes = serialize(createBundle(a.biblioteca, a.annotations, a.analyses, a.config.get(), { tema: 'escuro' }));
    const saida = join(a.folder, 'meu.blunderfind');
    writeFileSync(saida, bytes);
    const msSalvar = Date.now() - t0;

    const b = computador();
    const t1 = Date.now();
    const r = await applyBundle(readBundle(readFileSync(saida)), b.biblioteca, b.annotations, b.analyses, b.config);
    const msRestaurar = Date.now() - t1;

    console.log(`  ${antes} partidas -> arquivo de ${(statSync(saida).size / 1024).toFixed(0)} KB (salvar ${msSalvar} ms, restaurar ${msRestaurar} ms); anotações em ${r.annotations}; etiquetas novas: ${r.newTags.length}`);
    expect(b.biblioteca.size).toBe(antes);
    expect(r).toMatchObject({ added: antes, duplicates: 0, failures: 0 });
    expect(b.annotations.allGames().size).toBe(a.annotations.allGames().size);
    expect(b.config.get().myNames).toEqual(a.config.get().myNames);
    // restoring again changes nothing
    expect(await applyBundle(readBundle(readFileSync(saida)), b.biblioteca, b.annotations, b.analyses, b.config)).toMatchObject({ added: 0, duplicates: antes });
  }, 120_000);
});
