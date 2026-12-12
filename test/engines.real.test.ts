import { describe, expect, it } from 'vitest';
import { discover, testEngine } from '../src/core/engines';

/**
 * Test with real engines. It only runs if you point to the folder:
 * BLUNDERFIND_ENGINES=D:\Engines npm test
 */
const pasta = process.env['BLUNDERFIND_ENGINES'];

describe.skipIf(!pasta)('engines reais', () => {
  it('descobre e testa todos os engines da pasta', async () => {
    const busca = await discover(pasta!);
    console.log(`\nAchados: ${busca.engines.length}; ignorados: ${busca.ignored.length}`);
    for (const ig of busca.ignored) console.log(`  ignorado: ${ig.path} -> ${ig.reason}`);
    expect(busca.engines.length).toBeGreaterThan(0);

    for (const m of busca.engines) {
      const r = await testEngine(m);
      const linha = r.ok
        ? `OK   ${m.name.padEnd(34)} ${String(r.san ?? r.best).padEnd(5)} cp=${r.cp ?? '-'} prof=${r.depth ?? '-'} nodes=${r.nodes ?? '-'} ${r.ms}ms`
        : `FALHA ${m.name}: ${r.error}`;
      console.log(`  [${m.family}] ${linha}`);
      expect(r.ok, `${m.name}: ${r.ok ? '' : r.error}`).toBe(true);
    }
  }, 600_000);
});
