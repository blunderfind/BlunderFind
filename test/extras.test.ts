import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AnalysisStore } from '../src/core/analysis';
import { AnnotationStore } from '../src/core/annotations';
import { ExtrasStore, extractClocks, importClocks, normalizeExtras } from '../src/core/extras';
import { ConfigFile } from '../src/core/config';
import { detailGame } from '../src/core/gameDetail';
import { Library } from '../src/core/library';
import { applyBundle, createBundle, readBundle, serialize } from '../src/core/portability';

const CAB = (extra = '') =>
  '[Event "Rated Rapid game"]\n[Site "https://lichess.org/AbCdEfGh"]\n[Date "2026.10.01"]\n[White "Ana"]\n[Black "Manoale62"]\n' +
  '[Result "1-0"]\n[GameId "AbCdEfGh"]\n[UTCDate "2026.10.01"]\n[UTCTime "12:00:00"]\n[TimeControl "600+0"]\n' + extra + '\n';

/** What is already in the library: the ChessLog game, with evaluations (from another program) and without clocks. */
const JA_TENHO =
  CAB('[Annotator "CARA"]\n') +
  '1. e4 { [%eval 0.2] } e5 { [%eval 0.2] } 2. Qh5 { [%eval 0.1] } Nc6 { [%eval 0.0] } 3. Bc4 { [%eval 0.3] } Nf6 { [%eval #1] } 4. Qxf7# { [%eval #0] } 1-0\n';

/** The Lichess export with clocks: the same game, different comments. */
const DO_LICHESS =
  CAB() +
  '1. e4 { [%clk 0:10:00] } e5 { [%clk 0:10:00] } 2. Qh5 { [%clk 0:09:58] } Nc6 { [%clk 0:09:57] } 3. Bc4 { [%clk 0:09:50] } Nf6 { [%clk 0:09:50] } 4. Qxf7# { [%clk 0:09:49] } 1-0\n';

function pasta() {
  return mkdtempSync(join(tmpdir(), 'bf-comp-'));
}

describe('extrairRelogios', () => {
  it('lê o relógio de cada lance; PGN sem relógio (ou quase) dá null', () => {
    expect(extractClocks(DO_LICHESS)).toEqual(['0:10:00', '0:10:00', '0:09:58', '0:09:57', '0:09:50', '0:09:50', '0:09:49']);
    expect(extractClocks(JA_TENHO)).toBeNull();
  });

  it('aceita décimos de segundo', () => {
    expect(extractClocks('1. e4 { [%clk 0:00:09.4] } e5 { [%clk 0:00:08.1] } *')).toEqual(['0:00:09.4', '0:00:08.1']);
  });
});

describe('importarRelogios: só os tempos, sem reprocessar nada', () => {
  function montar() {
    const dir = pasta();
    const biblioteca = new Library(join(dir, 'biblioteca.json'));
    biblioteca.importText(JA_TENHO);
    const extras = new ExtrasStore(join(dir, 'complementos.json'));
    return { dir, biblioteca, extras: extras, id: biblioteca.list()[0]!.id };
  }

  it('acha a mesma partida pelo id de sempre e guarda só os relógios, sem tocar na partida guardada', () => {
    const { biblioteca, extras: complementos, id } = montar();
    const antes = biblioteca.get(id)!.pgn;
    const r = importClocks(DO_LICHESS, biblioteca, complementos);
    expect(r).toMatchObject({ read: 1, added: 1, alreadyHad: 0, noGame: 0, noClock: 0 });
    expect(biblioteca.get(id)!.pgn).toBe(antes); // the game (with CARA's evaluations) did not change by one character
    expect(biblioteca.size).toBe(1);
    expect(complementos.get(id)?.clocks).toHaveLength(7);
  });

  it('ao abrir a partida, o tempo gasto em cada lance aparece (e as avaliações do PGN continuam)', () => {
    const { biblioteca, extras: complementos, id } = montar();
    importClocks(DO_LICHESS, biblioteca, complementos);
    const d = detailGame(biblioteca.get(id)!.pgn, complementos.get(id));
    expect(d.moves.map((l) => l.spentMs)).toEqual([0, 0, 2000, 3000, 8000, 7000, 1000]);
    expect(d.moves[2]?.evaluation).toEqual({ cp: 10 }); // CARA's evaluation still holds
    // without the complement, the game is as before: no time at all
    expect(detailGame(biblioteca.get(id)!.pgn).moves[0]?.spentMs).toBeUndefined();
  });

  it('importar de novo não repete nem sobrescreve', () => {
    const { biblioteca, extras: complementos } = montar();
    importClocks(DO_LICHESS, biblioteca, complementos);
    const segunda = importClocks(DO_LICHESS, biblioteca, complementos);
    expect(segunda).toMatchObject({ added: 0, alreadyHad: 1 });
  });

  it('partida do arquivo que não está na biblioteca é só contada; o que não bate é ignorado', () => {
    const { biblioteca, extras: complementos } = montar();
    const outra = DO_LICHESS.replaceAll('AbCdEfGh', 'ZzZzZzZz').replace('"Ana"', '"Beto"'); // another real game
    expect(importClocks(outra, biblioteca, complementos)).toMatchObject({ added: 0, noGame: 1 });
    // the moves are the same but the file brings no clock: nothing is stored
    const semRelogio = JA_TENHO;
    expect(importClocks(semRelogio, biblioteca, complementos)).toMatchObject({ added: 0, noClock: 1 });
    expect(complementos.size).toBe(0);
  });

  it('acha a partida pelo código do Lichess mesmo quando o resto do cabeçalho mudou', () => {
    const { biblioteca, extras: complementos, id } = montar();
    const mudou = DO_LICHESS.replace('[UTCTime "12:00:00"]', '[UTCTime "12:00:01"]'); // outro id, mesmo GameId
    expect(importClocks(mudou, biblioteca, complementos)).toMatchObject({ added: 1 });
    expect(complementos.get(id)?.clocks).toBeDefined();
  });

  it('o endereço novo do Lichess (com /game/) e o código no cabeçalho também casam', () => {
    const { biblioteca, extras: complementos, id } = montar();
    const novo = DO_LICHESS.replace('https://lichess.org/AbCdEfGh', 'https://lichess.org/game/AbCdEfGh').replace('[GameId "AbCdEfGh"]\n', '');
    expect(importClocks(novo, biblioteca, complementos)).toMatchObject({ added: 1 });
    expect(complementos.get(id)?.clocks).toBeDefined();
  });

  it('uma partida que já traz relógio no próprio PGN não é mexida', () => {
    const dir = pasta();
    const biblioteca = new Library(join(dir, 'b.json'));
    biblioteca.importText(DO_LICHESS);
    const complementos = new ExtrasStore();
    expect(importClocks(DO_LICHESS, biblioteca, complementos)).toMatchObject({ added: 0, alreadyHad: 1 });
  });
});

describe('o armazém é feito para crescer', () => {
  it('guarda em arquivo e preserva camadas que esta versão não conhece', () => {
    const dir = pasta();
    const arquivo = join(dir, 'complementos.json');
    writeFileSync(arquivo, JSON.stringify({ version: 1, games: { g1: { camadaDoFuturo: { x: 1 } } } }));
    const a = new ExtrasStore(arquivo);
    a.setClocks('g1', ['0:10:00', '0:09:59']);
    a.write();
    const lido = JSON.parse(readFileSync(arquivo, 'utf8')) as { games: Record<string, Record<string, unknown>> };
    expect(lido.games['g1']?.['camadaDoFuturo']).toEqual({ x: 1 }); // not deleted
    expect(lido.games['g1']?.['clocks']).toEqual(['0:10:00', '0:09:59']);
  });

  it('mesclar nunca sobrescreve uma camada que já existe', () => {
    const a = new ExtrasStore();
    a.setClocks('g1', ['0:10:00', '0:09:59']);
    const novos = new Map([['g1', { clocks: ['0:01:00', '0:00:59'] }], ['g2', { clocks: ['0:05:00', '0:04:59'] }]]);
    expect(a.merge(novos)).toBe(1);
    expect(a.get('g1')?.clocks).toEqual(['0:10:00', '0:09:59']);
    expect(a.get('g2')?.clocks).toEqual(['0:05:00', '0:04:59']);
  });

  it('valida o que vem de fora: relógios mal formados e camadas desconhecidas somem', () => {
    expect(normalizeExtras({ clocks: ['0:10:00', 'lixo', 5] })).toEqual({ clocks: ['0:10:00', null, null] });
    expect(normalizeExtras({ clocks: ['lixo'] })).toBeUndefined();
    expect(normalizeExtras({ outra: 1 })).toBeUndefined();
    expect(normalizeExtras('texto')).toBeUndefined();
  });
});

describe('os tempos viajam no backup "mudar de computador"', () => {
  function computador() {
    const dir = pasta();
    return {
      biblioteca: new Library(join(dir, 'b.json')),
      annotations: new AnnotationStore(join(dir, 'a.json')),
      analyses: new AnalysisStore(join(dir, 'analises')),
      config: new ConfigFile(join(dir, 'c.json')),
      extras: new ExtrasStore(join(dir, 'complementos.json')),
    };
  }

  it('sai do computador antigo e chega ao novo, só para as partidas que existem lá', async () => {
    const a = computador();
    a.biblioteca.importText(JA_TENHO);
    importClocks(DO_LICHESS, a.biblioteca, a.extras);
    const bytes = serialize(createBundle(a.biblioteca, a.annotations, a.analyses, a.config.get(), {}, a.extras));
    const b = computador();
    const r = await applyBundle(readBundle(bytes), b.biblioteca, b.annotations, b.analyses, b.config, b.extras);
    expect(r.extras).toBe(1);
    const id = b.biblioteca.list()[0]!.id;
    expect(b.extras.get(id)?.clocks).toHaveLength(7);
  });

  it('backup de uma versão sem dados complementares continua abrindo', () => {
    const a = computador();
    a.biblioteca.importText(JA_TENHO);
    const p = createBundle(a.biblioteca, a.annotations, a.analyses, a.config.get(), {});
    const velho = { ...p } as Record<string, unknown>;
    delete velho['extras'];
    const lido = readBundle(serialize(velho as never));
    expect(lido.extras).toEqual({});
  });
});
