import { describe, expect, it } from 'vitest';
import { normalize } from '../src/core/config';
import { AnalysisQueue, type QueueState } from '../src/core/queue';
import { parallelAnalyses, threadsPerAnalysis } from '../src/core/parallel';

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function ate(cond: () => boolean, limite = 3000): Promise<void> {
  for (let i = 0; i < limite / 10 && !cond(); i++) await espera(10);
}

describe('quantas partidas analisar ao mesmo tempo', () => {
  const auto = normalize({}); // analisesSimultaneas: 0 = automatic

  it('automático: um terço dos processadores lógicos, no mínimo 1', () => {
    expect(parallelAnalyses(auto, 2)).toBe(1); // o Celeron
    expect(parallelAnalyses(auto, 4)).toBe(1);
    expect(parallelAnalyses(auto, 8)).toBe(2); // the laptop's i5
    expect(parallelAnalyses(auto, 16)).toBe(5);
  });

  it('a escolha manual vale, mas nunca passa dos processadores', () => {
    expect(parallelAnalyses(normalize({ parallelAnalyses: 4 }), 8)).toBe(4);
    expect(parallelAnalyses(normalize({ parallelAnalyses: 8 }), 4)).toBe(4);
    expect(normalize({ parallelAnalyses: 99 }).parallelAnalyses).toBe(8);
    expect(normalize({ parallelAnalyses: -2 }).parallelAnalyses).toBe(0);
  });

  it('cada engine fica com a metade dos processadores dividida entre as partidas', () => {
    expect(threadsPerAnalysis(1, 8)).toBe(4);
    expect(threadsPerAnalysis(2, 8)).toBe(2);
    expect(threadsPerAnalysis(4, 8)).toBe(1);
    expect(threadsPerAnalysis(4, 2)).toBe(1); // never less than 1
  });
});

describe('FilaAnalise com várias partidas ao mesmo tempo', () => {
  it('roda até o limite juntas, nunca mais, e termina todas', async () => {
    let juntas = 0;
    let maximo = 0;
    const feitas: string[] = [];
    const fila = new AnalysisQueue(
      async (id) => {
        maximo = Math.max(maximo, ++juntas);
        await espera(20);
        juntas--;
        feitas.push(id);
      },
      () => undefined,
      () => 3,
    );
    fila.add(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    await ate(() => !fila.state().active);
    expect(maximo).toBe(3);
    expect(feitas.sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(fila.state()).toMatchObject({ active: false, queued: 0, completed: 7, failures: [], activeOnes: [] });
  });

  it('o estado lista as que estão em análise e a fila não as conta', async () => {
    const estados: QueueState[] = [];
    const fila = new AnalysisQueue(
      async (_id, progresso) => {
        progresso(1, 4);
        await espera(30);
      },
      (e) => estados.push(e),
      () => 2,
    );
    fila.add(['a', 'b', 'c', 'd']);
    await ate(() => fila.state().activeOnes.length === 2);
    const agora = fila.state();
    expect(agora.activeOnes.map((x) => x.id).sort()).toEqual(['a', 'b']);
    expect(agora.queued).toBe(2);
    expect(agora.current?.id).toBe('a'); // the oldest
    await ate(() => !fila.state().active);
    expect(estados.some((e) => e.activeOnes.length === 2 && e.activeOnes.every((x) => x.done === 1 && x.total === 4))).toBe(true);
  });

  it('uma falha não atrapalha as outras que rodam juntas', async () => {
    const feitas: string[] = [];
    const fila = new AnalysisQueue(
      async (id) => {
        await espera(10);
        if (id === 'ruim') throw new Error('engine travou');
        feitas.push(id);
      },
      () => undefined,
      () => 3,
    );
    fila.add(['a', 'ruim', 'b', 'c']);
    await ate(() => !fila.state().active);
    expect(feitas.sort()).toEqual(['a', 'b', 'c']);
    expect(fila.state()).toMatchObject({ completed: 3, failures: [{ id: 'ruim', error: 'engine travou' }] });
  });

  it('cancelar interrompe todas as que rodam e esvazia a fila, sem acusar falha', async () => {
    let interrompidas = 0;
    const fila = new AnalysisQueue(
      async (_id, _p, cancelado) => {
        for (let i = 0; i < 100 && !cancelado(); i++) await espera(5);
        if (cancelado()) {
          interrompidas++;
          throw new Error('cancelado');
        }
      },
      () => undefined,
      () => 3,
    );
    fila.add(['a', 'b', 'c', 'd', 'e', 'f']);
    await ate(() => fila.state().activeOnes.length === 3);
    fila.cancel();
    await ate(() => !fila.state().active);
    expect(interrompidas).toBe(3);
    expect(fila.state()).toMatchObject({ active: false, queued: 0, activeOnes: [], failures: [] });
  });

  it('uma partida pedida logo depois de cancelar não nasce cancelada, mesmo com as outras ainda parando', async () => {
    const feitas: string[] = [];
    const fila = new AnalysisQueue(
      async (id, _p, cancelado) => {
        for (let i = 0; i < 30 && !cancelado(); i++) await espera(5);
        if (cancelado()) throw new Error('cancelado');
        feitas.push(id);
      },
      () => undefined,
      () => 2,
    );
    fila.add(['a', 'b', 'c']);
    await ate(() => fila.state().activeOnes.length === 2);
    fila.cancel();
    fila.add(['nova']);
    await ate(() => !fila.state().active);
    expect(feitas).toEqual(['nova']);
    expect(fila.state().failures).toEqual([]);
  });

  it('partidas pedidas no meio ocupam as vagas livres', async () => {
    let juntas = 0;
    let maximo = 0;
    const fila = new AnalysisQueue(
      async () => {
        maximo = Math.max(maximo, ++juntas);
        await espera(30);
        juntas--;
      },
      () => undefined,
      () => 3,
    );
    fila.add(['a']);
    await espera(5);
    fila.add(['b', 'c']);
    await ate(() => fila.state().activeOnes.length === 3, 500);
    expect(fila.state().activeOnes).toHaveLength(3);
    await ate(() => !fila.state().active);
    expect(maximo).toBe(3);
    expect(fila.state().completed).toBe(3);
  });

  it('mudar o limite vale na próxima partida que começa', async () => {
    let limite = 1;
    let juntas = 0;
    let maximo = 0;
    const fila = new AnalysisQueue(
      async () => {
        maximo = Math.max(maximo, ++juntas);
        await espera(15);
        juntas--;
      },
      () => undefined,
      () => limite,
    );
    fila.add(['a', 'b']);
    await ate(() => !fila.state().active);
    expect(maximo).toBe(1);
    limite = 2;
    fila.add(['c', 'd']);
    await ate(() => !fila.state().active);
    expect(maximo).toBe(2);
  });
});
