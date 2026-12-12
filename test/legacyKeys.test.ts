import { describe, expect, it } from 'vitest';
import { fromLegacy } from '../src/core/legacyKeys';
import type { SavedAnalysis } from '../src/core/analysis';

describe('fromLegacy: files written before the code was in English', () => {
  it('converts a saved analysis, at any depth, including the stalemate value', () => {
    const antigo = {
      versao: 1,
      motorId: 'sf',
      motorNome: 'Stockfish',
      limite: { depth: 14 },
      multipv: 3,
      criadaEm: '2026-10-01T00:00:00Z',
      posicoes: [{ linhas: [{ uci: 'e2e4', cp: 20 }], profundidade: 14 }, { linhas: [], terminal: 'afogado' }],
    };
    expect(fromLegacy<SavedAnalysis>(antigo)).toEqual({
      version: 1,
      engineId: 'sf',
      engineName: 'Stockfish',
      limit: { depth: 14 },
      multipv: 3,
      createdAt: '2026-10-01T00:00:00Z',
      positions: [{ lines: [{ uci: 'e2e4', cp: 20 }], depth: 14 }, { lines: [], terminal: 'stalemate' }],
    });
  });

  it('converts annotations, the library and the settings file', () => {
    expect(fromLegacy({ versao: 1, etiquetas: [{ nome: 'A', descricao: 'd' }], jogos: { abc123: { comentarios: { '3': 'x' }, marcas: { '5': 1 }, notas: 'n', ttt: { link: 'l', texto: 't' } } } })).toEqual({
      version: 1,
      tags: [{ name: 'A', description: 'd' }],
      games: { abc123: { comments: { '3': 'x' }, marks: { '5': 1 }, notes: 'n', ttt: { link: 'l', text: 't' } } },
    });
    expect(fromLegacy({ partidas: [{ id: 'a', brancas: 'Eu', pretas: 'Rival', data: '2026.10.01', resultado: '1-0', origem: 'lichess', deFen: false, cabecalhos: { White: 'Eu', Result: '1-0' } }] })).toEqual({
      games: [{ id: 'a', white: 'Eu', black: 'Rival', date: '2026.10.01', result: '1-0', origin: 'lichess', fromFen: false, headers: { White: 'Eu', Result: '1-0' } }],
    });
    expect(fromLegacy({ meusNomes: ['Eu'], idioma: 'pt', jogo: { cor: 'b', tempo: '5+0', motorId: 'sf', analisar: true } })).toEqual({
      myNames: ['Eu'],
      language: 'pt',
      game: { color: 'b', time: '5+0', engineId: 'sf', analyze: true },
    });
  });

  it('files already in the new format pass through unchanged (idempotent), and options keep their names', () => {
    const novo = { version: 1, engines: [{ id: 'sf', name: 'Stockfish', options: { Threads: '4', Hash: '128' } }] };
    expect(fromLegacy(novo)).toEqual(novo);
    expect(fromLegacy(fromLegacy({ motores: [{ nome: 'X', opcoes: { Threads: '4' } }] }))).toEqual({ engines: [{ name: 'X', options: { Threads: '4' } }] });
  });

  it('does not choke on arrays, null and plain values', () => {
    expect(fromLegacy([1, 'a', null, { nome: 'x' }])).toEqual([1, 'a', null, { name: 'x' }]);
    expect(fromLegacy(null)).toBeNull();
    expect(fromLegacy('texto')).toBe('texto');
  });
});
