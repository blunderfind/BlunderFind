import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AnalysisStore, type SavedAnalysis } from '../src/core/analysis';
import { AnnotationStore } from '../src/core/annotations';
import { ExtrasStore } from '../src/core/extras';
import { ConfigFile } from '../src/core/config';
import { Library } from '../src/core/library';
import { readGame } from '../src/core/pgn';
import { applyBundle, createBundle, readBundle, serialize } from '../src/core/portability';

const PGN_A = '[Event "A"]\n[Site "Lucas Chess"]\n[Date "2026.10.01"]\n[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n';
const PGN_B = '[Event "B"]\n[Site "Lucas Chess"]\n[Date "2026.10.02"]\n[White "Manoale62"]\n[Black "Beto"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n';

const analise = (): SavedAnalysis => ({
  version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '2026-10-30T00:00:00Z',
  positions: [{ lines: [{ uci: 'e2e4', cp: 30 }] }],
});

/** A library saved by an old version: the ids do not match today's formula and there is no idsVersao. */
function bibliotecaAntiga(pasta: string, ids: Record<string, string>): string {
  const caminho = join(pasta, 'biblioteca.json');
  const games = Object.entries(ids).map(([pgn, idAntigo]) => ({ ...readGame(pgn), id: idAntigo }));
  writeFileSync(caminho, JSON.stringify({ version: 1, games: games }));
  return caminho;
}

describe('corrigir os ids de uma biblioteca antiga', () => {
  it('uma biblioteca nova, ou vazia, já nasce atual', () => {
    expect(new Library().needsIdFix).toBe(false);
    const pasta = mkdtempSync(join(tmpdir(), 'bf-ids-'));
    const caminho = join(pasta, 'biblioteca.json');
    writeFileSync(caminho, JSON.stringify({ version: 1, games: [] }));
    expect(new Library(caminho).needsIdFix).toBe(false);
  });

  it('acha o id de hoje, devolve o que mudou e grava uma vez só', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'bf-ids-'));
    const caminho = bibliotecaAntiga(pasta, { [PGN_A]: 'idantigo00000001', [PGN_B]: readGame(PGN_B).id });
    const b = new Library(caminho);
    expect(b.needsIdFix).toBe(true);

    const mudou = await b.fixIds();
    expect([...mudou]).toEqual([['idantigo00000001', readGame(PGN_A).id]]); // only the one that was wrong
    expect(b.list().map((p) => p.id).sort()).toEqual([readGame(PGN_A).id, readGame(PGN_B).id].sort());
    expect(b.needsIdFix).toBe(false);

    const depois = new Library(caminho); // what was saved
    expect(depois.needsIdFix).toBe(false);
    expect(depois.get(readGame(PGN_A).id)?.pgn).toBe(PGN_A);
    expect(depois.get('idantigo00000001')).toBeUndefined();
  });

  it('duas entradas que dão o mesmo id viram uma só, e o mapa leva as duas ao id novo', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'bf-ids-'));
    const caminho = join(pasta, 'biblioteca.json');
    writeFileSync(caminho, JSON.stringify({ version: 1, games: [{ ...readGame(PGN_A), id: 'velho1' }, { ...readGame(PGN_A), id: 'velho2' }] }));
    const b = new Library(caminho);
    const mudou = await b.fixIds();
    expect(b.size).toBe(1);
    expect([...mudou.values()]).toEqual([readGame(PGN_A).id, readGame(PGN_A).id]);
  });

  it('leva junto as análises, as anotações e os relógios (o que já existe no id novo tem prioridade)', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'bf-ids-'));
    const caminho = bibliotecaAntiga(pasta, { [PGN_A]: 'velho1' });
    const analises = new AnalysisStore(join(pasta, 'analises'));
    const anotacoes = new AnnotationStore(join(pasta, 'anotacoes.json'));
    const complementos = new ExtrasStore(join(pasta, 'complementos.json'));
    analises.save('velho1', analise());
    anotacoes.save('velho1', { tags: ['Peças soltas'], notes: 'nota velha' });
    complementos.setClocks('velho1', { moves: [1000, 2000] } as never);

    const novo = readGame(PGN_A).id;
    await new Library(caminho).fixIds((m) => {
      analises.rename(m);
      anotacoes.renameIds(m);
      complementos.renameIds(m);
    });

    expect(analises.ids()).toEqual(new Set([novo]));
    expect(anotacoes.get(novo)?.notes).toBe('nota velha');
    expect(anotacoes.get('velho1')).toBeUndefined();
    expect(complementos.get(novo)?.clocks).toBeDefined();
    expect(complementos.get('velho1')).toBeUndefined();
  });

  it('se o id novo já tem análise, a que está lá fica e a antiga some', () => {
    const analises = new AnalysisStore(join(mkdtempSync(join(tmpdir(), 'bf-ids-')), 'analises'));
    analises.save('velho', { ...analise(), engineName: 'Antigo' });
    analises.save('novo', { ...analise(), engineName: 'Atual' });
    analises.rename(new Map([['velho', 'novo']]));
    expect(analises.ids()).toEqual(new Set(['novo']));
    expect(analises.get('novo')?.engineName).toBe('Atual');
  });

  it('o caso que falhou: depois da correção, a análise chega ao outro computador e a ida e volta não duplica', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'bf-ids-'));
    const caminho = bibliotecaAntiga(pasta, { [PGN_A]: 'velho1', [PGN_B]: 'velho2' });
    const origem = {
      biblioteca: new Library(caminho),
      annotations: new AnnotationStore(join(pasta, 'anotacoes.json')),
      analyses: new AnalysisStore(join(pasta, 'analises')),
      config: new ConfigFile(join(pasta, 'config.json')),
      extras: new ExtrasStore(join(pasta, 'complementos.json')),
    };
    origem.analyses.save('velho1', analise());
    await origem.biblioteca.fixIds((m) => {
      origem.analyses.rename(m);
      origem.annotations.renameIds(m);
      origem.extras.renameIds(m);
    });
    const bytes = serialize(createBundle(origem.biblioteca, origem.annotations, origem.analyses, origem.config.get(), {}, origem.extras));

    const outra = mkdtempSync(join(tmpdir(), 'bf-ids-'));
    const destino = {
      biblioteca: new Library(join(outra, 'biblioteca.json')),
      annotations: new AnnotationStore(join(outra, 'anotacoes.json')),
      analyses: new AnalysisStore(join(outra, 'analises')),
      config: new ConfigFile(join(outra, 'config.json')),
    };
    const r = await applyBundle(readBundle(bytes), destino.biblioteca, destino.annotations, destino.analyses, destino.config);
    expect(r.analyses).toBe(1); // the old analysis travels along
    // and the return trip creates no copies: the ids on both sides are the same
    const volta = await origem.biblioteca.importTextAsync([PGN_A, PGN_B].join('\n\n'));
    expect(volta).toMatchObject({ added: 0, duplicates: 2 });
  });
});
