import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AnalysisStore, type SavedAnalysis } from '../src/core/analysis';
import { AnnotationStore } from '../src/core/annotations';
import { ConfigFile } from '../src/core/config';
import { Library } from '../src/core/library';
import { applyBundle, createBundle, readBundle, InvalidBundle, serialize } from '../src/core/portability';

const PGN_A = '[Event "A"]\n[Date "2026.10.01"]\n[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n';
const PGN_B = '[Event "B"]\n[Date "2026.10.02"]\n[White "Manoale62"]\n[Black "Beto"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n';

const analise = (): SavedAnalysis => ({
  version: 1, engineId: 'sf-linux', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '2026-10-30T00:00:00Z',
  positions: [{ lines: [{ uci: 'e2e4', cp: 30 }] }],
});

/** A complete "computer", in a temporary folder. */
function computador() {
  const folder = mkdtempSync(join(tmpdir(), 'bf-port-'));
  return {
    folder: folder,
    biblioteca: new Library(join(folder, 'biblioteca.json')),
    annotations: new AnnotationStore(join(folder, 'anotacoes.json')),
    analyses: new AnalysisStore(join(folder, 'analises')),
    config: new ConfigFile(join(folder, 'config.json')),
  };
}

function origem() {
  const o = computador();
  o.biblioteca.importText(`${PGN_A}\n${PGN_B}`);
  const [a, b] = o.biblioteca.list();
  o.annotations.save(a!.id, { tags: ['Peças soltas'], notes: 'Deixei a dama solta.' });
  o.annotations.addTags([{ name: 'Minha etiqueta', description: 'criada por mim' }]);
  o.analyses.save(b!.id, analise());
  o.config.save({ myNames: ['Manoale62'], depth: 18, analysisEngineId: 'stockfish-windows-exe', game: { engineId: 'maia-windows', time: '5+3' } });
  return { ...o, ids: { a: a!.id, b: b!.id } };
}

describe('mudar de computador: levar tudo num arquivo só', () => {
  it('o pacote leva partidas, anotações, análises e ajustes, mas não a escolha de engine', () => {
    const o = origem();
    const p = createBundle(o.biblioteca, o.annotations, o.analyses, o.config.get(), { tema: 'escuro', lixo: 'x' });
    expect(p.pgns).toHaveLength(2);
    expect(p.annotations[o.ids.a]?.notes).toBe('Deixei a dama solta.');
    expect(Object.keys(p.analyses)).toEqual([o.ids.b]);
    expect(p.config.depth).toBe(18);
    expect(p.config.analysisEngineId).toBeUndefined();
    expect(p.config.game?.engineId).toBeUndefined();
    expect(p.config.game?.time).toBe('5+3');
    expect(p.screenPrefs).toEqual({ tema: 'escuro' }); // only the known preferences
  });

  it('restaura num computador vazio e fica igual', async () => {
    const o = origem();
    const bytes = serialize(createBundle(o.biblioteca, o.annotations, o.analyses, o.config.get(), { escalaTabuleiro: '0.9' }));
    const novo = computador();
    const r = await applyBundle(readBundle(bytes), novo.biblioteca, novo.annotations, novo.analyses, novo.config);
    expect(r).toMatchObject({ added: 2, duplicates: 0, failures: 0, annotations: 1, analyses: 1 });
    expect(r.newTags).toEqual(['Minha etiqueta']);
    expect(r.screenPrefs).toEqual({ escalaTabuleiro: '0.9' });
    // the games get the same ids (they are re-read from the PGN), so annotations and analyses find their place
    expect(novo.biblioteca.get(o.ids.a)).toBeDefined();
    expect(novo.annotations.get(o.ids.a)?.tags).toEqual(['Peças soltas']);
    expect(novo.analyses.get(o.ids.b)?.engineName).toBe('Stockfish 19');
    const cfg = novo.config.get();
    expect(cfg.myNames).toEqual(['Manoale62']);
    expect(cfg.depth).toBe(18);
    expect(cfg.analysisEngineId).toBeUndefined(); // the new computer's engine is chosen there
  });

  it('restaurar duas vezes não duplica nada', async () => {
    const o = origem();
    const bytes = serialize(createBundle(o.biblioteca, o.annotations, o.analyses, o.config.get(), {}));
    const novo = computador();
    await applyBundle(readBundle(bytes), novo.biblioteca, novo.annotations, novo.analyses, novo.config);
    const segunda = await applyBundle(readBundle(bytes), novo.biblioteca, novo.annotations, novo.analyses, novo.config);
    expect(segunda).toMatchObject({ added: 0, duplicates: 2, analyses: 0, newTags: [] });
    expect(novo.biblioteca.size).toBe(2);
    expect(novo.config.get().myNames).toEqual(['Manoale62']);
  });

  it('não apaga nem sobrescreve o que já existe no computador novo', async () => {
    const o = origem();
    const bytes = serialize(createBundle(o.biblioteca, o.annotations, o.analyses, o.config.get(), {}));
    const novo = computador();
    novo.biblioteca.importText(`${PGN_A}\n${PGN_B}`); // both games are already here
    novo.annotations.save(o.ids.a, { notes: 'Minha nota daqui.', tags: ['Teoria de abertura'] });
    novo.analyses.save(o.ids.b, { ...analise(), engineName: 'Engine daqui' });
    novo.config.save({ myNames: ['Alencar'], analysisEngineId: 'motor-do-linux' });
    await applyBundle(readBundle(bytes), novo.biblioteca, novo.annotations, novo.analyses, novo.config);
    const a = novo.annotations.get(o.ids.a)!;
    expect(a.notes).toBe('Minha nota daqui.'); // the text that was already here takes priority
    expect([...a.tags].sort()).toEqual(['Peças soltas', 'Teoria de abertura']); // etiquetas somam
    expect(novo.analyses.get(o.ids.b)?.engineName).toBe('Engine daqui'); // the analysis that already exists stays
    expect(novo.config.get().myNames).toEqual(['Alencar', 'Manoale62']);
    expect(novo.config.get().analysisEngineId).toBe('motor-do-linux'); // o engine escolhido aqui continua
  });

  it('num programa que já tem partidas, os ajustes e o idioma de quem recebe ficam', async () => {
    const o = origem();
    const p = createBundle(o.biblioteca, o.annotations, o.analyses, { ...o.config.get(), language: 'pt' }, { tema: 'escuro' });
    const novo = computador();
    novo.biblioteca.importText(PGN_A);
    novo.config.save({ myNames: ['Outro'], depth: 12, language: 'en' });
    const r = await applyBundle(readBundle(serialize(p)), novo.biblioteca, novo.annotations, novo.analyses, novo.config);
    expect(novo.config.get()).toMatchObject({ depth: 12, language: 'en', myNames: ['Outro', 'Manoale62'] });
    expect(r.screenPrefs).toEqual({});
  });

  it('noutro perfil, só os nomes vão, e para o perfil: os ajustes não mudam', async () => {
    const o = origem();
    const bytes = serialize(createBundle(o.biblioteca, o.annotations, o.analyses, o.config.get(), { tema: 'escuro' }));
    const novo = computador();
    novo.config.save({ myNames: ['Principal'], depth: 12 });
    let doPerfil: string[] = [];
    await applyBundle(readBundle(bytes), novo.biblioteca, novo.annotations, novo.analyses, novo.config, undefined, undefined, { profileNames: (n) => (doPerfil = n) });
    expect(doPerfil).toEqual(['Manoale62']);
    expect(novo.config.get()).toMatchObject({ depth: 12, myNames: ['Principal'] });
  });

  it('anotação e análise de partida que não está no pacote são ignoradas', async () => {
    const o = origem();
    const p = createBundle(o.biblioteca, o.annotations, o.analyses, o.config.get(), {});
    p.annotations['id-que-nao-existe'] = { tags: ['x'], notes: 'órfã' };
    p.analyses['outro-id'] = analise();
    const novo = computador();
    const r = await applyBundle(readBundle(serialize(p)), novo.biblioteca, novo.annotations, novo.analyses, novo.config);
    expect(r.annotations).toBe(1);
    expect(r.analyses).toBe(1);
    expect(novo.annotations.get('id-que-nao-existe')).toBeUndefined();
  });
});

describe('arquivo de fora não é de confiança', () => {
  it('rejeita o que não é um backup', () => {
    expect(() => readBundle(Buffer.from('isto não é um backup'))).toThrow(InvalidBundle);
    expect(() => readBundle(gzipSync(Buffer.from('{ não é json')))).toThrow(InvalidBundle);
    expect(() => readBundle(gzipSync(Buffer.from(JSON.stringify({ format: 'outro', version: 1 }))))).toThrow(InvalidBundle);
    expect(() => readBundle(gzipSync(Buffer.from(JSON.stringify({ format: 'blunderfind-backup', version: 99 }))))).toThrow(InvalidBundle);
  });

  it('ignora o lixo dentro de um backup válido em vez de quebrar', async () => {
    const bruto = {
      format: 'blunderfind-backup', version: 1, pgns: [PGN_A, 42, null], tags: [{ name: 'ok' }, 7, { semNome: true }],
      annotations: { x: { tags: 'não é lista', notes: 5 } }, analyses: { x: { version: 2 }, y: 'texto' },
      config: { depth: 9999, language: 'klingon' }, screenPrefs: { tema: 'escuro', outraCoisa: 'x', escalaTabuleiro: 'a'.repeat(100) },
    };
    const p = readBundle(gzipSync(Buffer.from(JSON.stringify(bruto))));
    expect(p.pgns).toEqual([PGN_A]);
    expect(p.tags).toEqual([{ name: 'ok', description: '' }]);
    expect(p.analyses).toEqual({});
    expect(p.screenPrefs).toEqual({ tema: 'escuro' });
    const novo = computador();
    await applyBundle(p, novo.biblioteca, novo.annotations, novo.analyses, novo.config);
    expect(novo.config.get().depth).toBe(30); // absurd values are corrected by the usual rules
    expect(novo.config.get().language).toBe('auto');
  });
});
