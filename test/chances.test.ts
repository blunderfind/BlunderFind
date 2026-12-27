import { describe, expect, it } from 'vitest';
import { applyAnalysis, type SavedAnalysis } from '../src/core/analysis';
import { detailGame } from '../src/core/gameDetail';
import { summarizeGame } from '../src/core/report';
import { gameFromSummary } from '../src/core/profile';

const pos = (uci: string, cp: number) => ({ lines: [{ uci, cp }] });

/** 2...Nc6 is Black's clear mistake; White's answer 3.Bc4 gives it all back (or keeps it). Evaluations: side to move. */
function analisado(depoisDaResposta: number, melhorAntes = 'f1b5') {
  const d = detailGame('[White "Manoale62"]\n[Black "Ana"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *');
  const a: SavedAnalysis = {
    version: 1, engineId: 'sf', engineName: 'Stockfish 19', limit: { depth: 14 }, multipv: 3, createdAt: '',
    positions: [
      pos('e2e4', 30),
      pos('e7e5', -30),
      pos('g1f3', 30),
      pos('g8f6', -30), // Black to move: should be -30, plays Nc6
      pos(melhorAntes, 300), // after 2...Nc6 White is +300: the chance
      pos('g8f6', depoisDaResposta), // after 3.Bc4, Black to move
    ],
  };
  return applyAnalysis(d, a);
}

const jogo = (depoisDaResposta: number, melhorAntes?: string) => summarizeGame(analisado(depoisDaResposta, melhorAntes), { white: 'Manoale62', black: 'Ana' }, ['Manoale62']);

describe('chances que o adversário deu', () => {
  it('conta a chance e marca como desperdiçada quando a resposta devolve tudo', () => {
    const r = jogo(0)!;
    expect(r.white.chancesGiven).toBe(1);
    expect(r.white.wastedChances).toHaveLength(1);
    expect(r.white.wastedChances[0]!.given).toBe('2...Nc6');
    expect(r.white.wastedChances[0]!.san).toBe('Bc4');
  });

  it('chance aproveitada: conta como dada, não como desperdiçada', () => {
    const r = jogo(-290)!;
    expect(r.white.chancesGiven).toBe(1);
    expect(r.white.wastedChances).toHaveLength(0);
  });

  it('aproveitada com o lance do engine: entra na lista das aproveitadas do perfil', () => {
    const d = analisado(-290, 'f1c4');
    const r = summarizeGame(d, { white: 'Manoale62', black: 'Ana' }, ['Manoale62'])!;
    expect(r.white.takenChances).toEqual([{ ply: 5, number: '3.', san: 'Bc4' }]);
    expect(gameFromSummary('x', d, r, 'lichess', false)!.takenList).toEqual([{ ply: 5, gift: 'gift_quiet', number: '3.', san: 'Bc4' }]);
  });

  it('aproveitada com outro lance bom: entra na lista, e o conceito é o do melhor lance do engine', () => {
    const d = analisado(-290);
    const r = summarizeGame(d, { white: 'Manoale62', black: 'Ana' }, ['Manoale62'])!;
    expect(r.white.takenChances).toEqual([{ ply: 5, number: '3.', san: 'Bc4' }]);
    expect(gameFromSummary('x', d, r, 'lichess', false)!.takenList).toEqual([{ ply: 5, gift: 'gift_quiet', number: '3.', san: 'Bc4' }]);
  });
});
