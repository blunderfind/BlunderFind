import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AnnotationStore } from '../src/core/annotations';
import { ConfigFile } from '../src/core/config';
import { importChessLog } from '../src/core/chesslog';
import { ExtrasStore, importClocks } from '../src/core/extras';
import { detailGame, parseMoves } from '../src/core/gameDetail';
import { Library } from '../src/core/library';
import { splitHeaders } from '../src/core/pgn';

/**
 * With the real data: imports the ChessLog backup, builds a "Lichess export with clocks" of the same games (without
 * CARA's evaluations) and checks that the clocks find each game WITHOUT touching any of them. It only runs if you
 * point to the file:  BLUNDERFIND_BACKUP=C:\...\chesslog-backup-2026-10-30.json npm test
 */
const arquivo = process.env['BLUNDERFIND_BACKUP'];

/**
 * What Lichess would export: the same headers and moves, with the clock on each move (and without the evaluations).
 */
function exportDoLichess(pgn: string): string {
  const { header: cab, moves: lances } = splitHeaders(pgn);
  const cabecalhos = Object.entries(cab).map(([k, v]) => `[${k} "${v}"]`).join('\n');
  const tokens = parseMoves(lances);
  let t = 600;
  const mov = tokens.map((l, i) => {
    t -= 3;
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    const num = i % 2 === 0 ? `${i / 2 + 1}. ` : '';
    return `${num}${l.san} { [%clk ${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}] }`;
  });
  return `${cabecalhos}\n\n${mov.join(' ')} ${cab['Result'] ?? '*'}\n`;
}

describe.skipIf(!arquivo)('relógios com os dados reais', () => {
  it('acha as partidas do ChessLog sem mexer em nenhuma e sem demorar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bf-real2-'));
    const biblioteca = new Library(join(dir, 'b.json'));
    importChessLog(readFileSync(arquivo!, 'utf8'), biblioteca, new AnnotationStore(join(dir, 'a.json')), new ConfigFile(join(dir, 'c.json')));
    const total = biblioteca.size;
    const hashes = (b: Library) => createHash('sha1').update(b.allGames().map((p) => p.id + p.pgn).sort().join('|')).digest('hex');
    const antes = hashes(biblioteca);

    const lichess = biblioteca.allGames().filter((p) => /lichess\.org/.test(p.headers['Site'] ?? '')).map((p) => exportDoLichess(p.pgn));
    const complementos = new ExtrasStore(join(dir, 'complementos.json'));
    const t0 = Date.now();
    const r = importClocks(lichess.join('\n\n'), biblioteca, complementos);
    const ms = Date.now() - t0;

    console.log(`  ${total} partidas na biblioteca; export com ${r.read} do Lichess: ${r.added} receberam relógio, ${r.noGame} sem partida, ${r.noClock} sem relógio; ${ms} ms`);
    expect(r.read).toBeGreaterThan(250);
    expect(r.added).toBe(r.read); // todas casaram
    expect(r.noGame).toBe(0);
    expect(hashes(biblioteca)).toBe(antes); // nenhuma partida foi tocada
    expect(biblioteca.size).toBe(total);

    // any game gains the time spent on each move
    const exemplo = biblioteca.allGames().find((p) => complementos.get(p.id)?.clocks)!;
    const d = detailGame(exemplo.pgn, complementos.get(exemplo.id));
    expect(d.moves.every((l) => l.spentMs !== undefined)).toBe(true);
    // importing again repeats nothing
    expect(importClocks(lichess.join('\n\n'), biblioteca, complementos)).toMatchObject({ added: 0, alreadyHad: r.read });
  }, 180_000);
});
