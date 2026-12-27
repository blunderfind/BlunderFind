import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeProfileCache, readProfileCache } from '../src/core/profileCache';
import { applyAnalysis, type SavedAnalysis, type AnalyzedPosition } from '../src/core/analysis';
import { detailGame } from '../src/core/gameDetail';
import { gameFromSummary, PROFILE_VERSION, type ProfileGame } from '../src/core/profile';
import { summarizeGame } from '../src/core/report';

let pasta: string;
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'blunderfind-cache-'));
});
afterEach(() => rmSync(pasta, { recursive: true, force: true }));

const registro = (id: string): ProfileGame => ({ id, date: '2026.10.01', origin: 'lichess', myElo: 1000 }) as ProfileGame;

describe('cache do perfil em disco', () => {
  it('o que foi gravado volta igual, inclusive as partidas sem registro (null)', () => {
    const arquivo = join(pasta, 'perfil-cache.json');
    const mapa = new Map<string, ProfileGame | null>([['a|1|-|Eu', registro('a')], ['b|p|-|Eu', null]]);
    writeProfileCache(arquivo, mapa);
    expect(readProfileCache(arquivo)).toEqual(mapa);
  });

  it('arquivo ausente, estragado ou de outra versão vale como cache vazio', () => {
    const arquivo = join(pasta, 'perfil-cache.json');
    expect(readProfileCache(arquivo).size).toBe(0);
    expect(readProfileCache(undefined).size).toBe(0);
    writeFileSync(arquivo, '{ isto não é json', 'utf8');
    expect(readProfileCache(arquivo).size).toBe(0);
    writeFileSync(arquivo, JSON.stringify({ version: PROFILE_VERSION + 1, records: { x: registro('x') } }), 'utf8');
    expect(readProfileCache(arquivo).size).toBe(0);
  });

  it('grava por inteiro e não deixa arquivo temporário para trás', () => {
    const arquivo = join(pasta, 'perfil-cache.json');
    writeProfileCache(arquivo, new Map([['a|1|-|Eu', registro('a')]]));
    writeProfileCache(arquivo, new Map([['b|1|-|Eu', registro('b')]]));
    expect([...readProfileCache(arquivo).keys()]).toEqual(['b|1|-|Eu']);
    expect(() => readFileSync(`${arquivo}.tmp`)).toThrow();
  });

  it('LEMBRETE: se os campos do registro mudarem, suba VERSAO_PERFIL (senão o cache velho aparece na tela)', () => {
    const d = pastor();
    const r = summarizeGame(d, { white: 'Ana', black: 'Manoale62' }, ['Manoale62'])!;
    const reg = gameFromSummary('x', d, r, 'lichess', false)!;
    expect(Object.keys(reg).sort()).toEqual(CAMPOS);
    expect(PROFILE_VERSION).toBe(23);
  });
});

const pos = (uci: string, cp: number): AnalyzedPosition => ({ lines: [{ uci, cp }] });

/** Scholar's mate with analysis: Black (you) goes wrong with 3...Nf6?? and gets mated. */
function pastor(): ReturnType<typeof applyAnalysis> {
  const d = detailGame(
    '[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n[TimeControl "600+6"]\n\n' +
      '1. e4 { [%clk 0:10:04] } e5 { [%clk 0:10:03] } 2. Qh5 { [%clk 0:10:08] } Nc6 { [%clk 0:10:02] } ' +
      '3. Bc4 { [%clk 0:10:11] } Nf6 { [%clk 0:10:00] } 4. Qxf7# { [%clk 0:10:15] } 1-0',
  );
  const a: SavedAnalysis = {
    version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '',
    positions: [
      { lines: [{ uci: 'e2e4', cp: 30 }, { uci: 'd2d4', cp: 28 }, { uci: 'g1f3', cp: 25 }] },
      { lines: [{ uci: 'e7e5', cp: -30 }, { uci: 'c7c5', cp: -35 }] },
      pos('g1f3', 25),
      pos('b8c6', -10),
      pos('f1c4', 30),
      { lines: [{ uci: 'g7g6', cp: -40 }, { uci: 'd8e7', cp: -45 }] },
      { lines: [{ uci: 'd1f7', mate: 1 }] },
      { lines: [], terminal: 'mate' },
    ],
  };
  return applyAnalysis(d, a);
}

/**
 * The fields of a record today. If this test fails, the record changed: check, raise VERSAO_PERFIL and update the
 * list.
 */
const CAMPOS: string[] = ["accuracy","avgLoss","blunders","chances","color","date","decisive","extras","forked","fromFen","habits","id","knightLeft","lossByOneMove","mateList","missedMates","moves","myElo","opening","opponent","opponentElo","origin","pace","peak","peakMoveNumber","peakPly","phases","resignation","result","source","takenList","timeControl","unconvertedAdvantage","utcTime","wastedList"];
