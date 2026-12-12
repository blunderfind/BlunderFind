import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { openConfigured, discover, defaultLimit, type EngineConfig } from '../src/core/engines';

/**
 * Maia's networks must get stronger as the number in the name grows (1100 < 1300 < 1500...). Plays a mini-tournament
 * between them, 1 node per move (the way the app plays). It only runs with the engines:
 * BLUNDERFIND_ENGINES=D:\Engines npm test
 */
const pasta = process.env['BLUNDERFIND_ENGINES'];
const NIVEIS = [1100, 1300, 1500, 1700, 1900];

// short openings (moves in UCI) so the games are not all the same: Maia at 1 node is deterministic
const ABERTURAS = [
  'e2e4 e7e5 g1f3 b8c6',
  'd2d4 d7d5 c2c4 e7e6',
  'e2e4 c7c5 g1f3 d7d6',
  'c2c4 e7e5 b1c3 g8f6',
  'd2d4 g8f6 c2c4 g7g6',
].map((l) => l.split(' '));

type Aberto = Awaited<ReturnType<typeof openConfigured>>;

async function jogar(brancas: Aberto, pretas: Aberto, abertura: string[]): Promise<number> {
  const x = new Chess();
  const lances = [...abertura];
  for (const u of abertura) x.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  while (!x.isGameOver() && !x.isDraw() && lances.length < 200) {
    const motor = x.turn() === 'w' ? brancas : pretas;
    const r = await motor.engine.analyze({ moves: lances }, defaultLimit('maia'), undefined, 30_000);
    if (r.best === '(none)') break;
    x.move({ from: r.best.slice(0, 2), to: r.best.slice(2, 4), promotion: r.best[4] });
    lances.push(r.best);
  }
  if (x.isCheckmate()) return x.turn() === 'w' ? 0 : 1; // the player to move got mated
  return 0.5;
}

describe.skipIf(!pasta)('força das Maias', () => {
  it('cada rede é mais forte que as de nível menor', async () => {
    const { engines: motores } = await discover(pasta!);
    const redes = NIVEIS.map((n) => motores.find((m) => m.family === 'maia' && m.name === `Maia ${n}`) as EngineConfig);
    expect(redes.every(Boolean), 'faltam redes da Maia na pasta').toBe(true);

    const abertos = await Promise.all(redes.map((r) => openConfigured(r)));
    const pontos = new Map<number, number>(NIVEIS.map((n) => [n, 0]));
    const confrontos: string[] = [];
    try {
      for (let i = 0; i < NIVEIS.length; i++) {
        for (let j = i + 1; j < NIVEIS.length; j++) {
          let ponto = 0; // points of the stronger one (j)
          for (const ab of ABERTURAS) {
            const comoBrancasFraca = await jogar(abertos[i]!, abertos[j]!, ab); // i (weak) as White: 1 = weak won
            const comoBrancasForte = await jogar(abertos[j]!, abertos[i]!, ab); // j (strong) as White: 1 = strong won
            ponto += 1 - comoBrancasFraca + comoBrancasForte;
          }
          const fraca = NIVEIS[i]!;
          const forte = NIVEIS[j]!;
          pontos.set(forte, (pontos.get(forte) ?? 0) + ponto);
          pontos.set(fraca, (pontos.get(fraca) ?? 0) + ABERTURAS.length * 2 - ponto);
          confrontos.push(`${forte} x ${fraca}: ${ponto} a ${ABERTURAS.length * 2 - ponto}`);
        }
      }
    } finally {
      await Promise.all(abertos.map((a) => a.engine.finish().catch(() => undefined)));
    }

    console.log('\nConfrontos (pontos do mais forte x do mais fraco, em 10 partidas):');
    for (const c of confrontos) console.log('  ' + c);
    console.log('Pontos no torneio (40 partidas cada):');
    for (const n of NIVEIS) console.log(`  Maia ${n}: ${pontos.get(n)}`);

    expect(pontos.get(1900)!).toBeGreaterThan(pontos.get(1100)!);
    expect(pontos.get(1700)!).toBeGreaterThan(pontos.get(1100)!);
    expect(pontos.get(1500)!).toBeGreaterThan(pontos.get(1100)!);
  }, 900_000);
});
