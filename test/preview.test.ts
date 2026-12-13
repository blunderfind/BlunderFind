import { describe, expect, it } from 'vitest';
import { Library } from '../src/core/library';
import { count, monthsOfFile, passes, pacesOfFile, defaultPaces, controlLabel, correspondenceDays, NO_PACE } from '../src/core/preview';

const SANS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Nb8', 'd4', 'Nbd7'];

/** A game in Lichess format: id, pace, month and how many half-moves. */
const jogo = (id: string, controle: string | undefined, mes: string, lances: number, relogio = false) => {
  const mov = SANS.slice(0, lances)
    .map((s, i) => `${i % 2 === 0 ? `${i / 2 + 1}. ` : ''}${s}${relogio ? ' { [%clk 0:05:00] }' : ''}`)
    .join(' ');
  const tc = controle ? `[TimeControl "${controle}"]\n` : '';
  return `[Event "x"]\n[Site "https://lichess.org/${id}"]\n[Date "${mes}.10"]\n[White "Ana"]\n[Black "Manoale62"]\n[Result "1-0"]\n[GameId "${id}"]\n[UTCDate "${mes}.10"]\n${tc}\n${mov} 1-0\n`;
};

const arquivo = [
  jogo('AAAAAAA1', '60+0', '2026.01', 20), // bullet
  jogo('AAAAAAA2', '180+2', '2026.01', 20), // 3+2
  jogo('AAAAAAA3', '300+0', '2026.02', 20), // 5+0
  jogo('AAAAAAA4', '300+0', '2026.03', 6), // 5+0, curta
  jogo('AAAAAAA5', '600+0', '2026.03', 20, true), // 10+0 with a clock
  jogo('AAAAAAA6', undefined, '2026.03', 20), // no pace
  jogo('AAAAAAA7', '1/86400', '2026.02', 20), // correspondence
].join('\n\n');

describe('prévia da importação', () => {
  it('lê o arquivo sem importar nada e reconhece o que já existe', async () => {
    const b = new Library();
    await b.importTextAsync(jogo('AAAAAAA3', '300+0', '2026.02', 20));
    const registros = b.preview(arquivo);
    expect(registros).toHaveLength(7);
    expect(registros.filter((r) => r.exists)).toHaveLength(1);
    expect(b.size).toBe(1); // the preview imported nothing
    expect(registros[4]).toMatchObject({ timeControl: '600+0', plyCount: 20, month: '2026-03', clock: true });
    expect(registros[5]?.timeControl).toBe(NO_PACE);
  });

  it('por padrão deixa de fora o que tem menos de 5 minutos, e mantém sem ritmo e por correspondência', () => {
    const registros = new Library().preview(arquivo);
    expect(defaultPaces(registros).sort()).toEqual(['1/86400', '300+0', '600+0', NO_PACE].sort());
  });

  it('lista os ritmos do mais curto ao mais longo, contando só as partidas que passam nos outros filtros', () => {
    const registros = new Library().preview(arquivo);
    expect(pacesOfFile(registros, { minMoves: 5 }).map((r) => [r.timeControl, r.games])).toEqual([
      ['60+0', 1],
      ['180+2', 1],
      ['300+0', 1], // the short 5+0 does not count with a minimum of 5 moves
      ['600+0', 1],
      ['1/86400', 1],
      [NO_PACE, 1],
    ]);
  });

  it('conta o que entra, o que é curto, o que sai pelas escolhas, o relógio e o tempo de análise', () => {
    const b = new Library();
    const registros = b.preview(arquivo);
    const c = count(registros, { timeControls: ['300+0', '600+0'], minMoves: 5, from: '2026-03' });
    // the February 5+0 is out by the period; the short 5+0 is out by the minimum; only the March 10+0 gets in
    expect(c).toMatchObject({ enter: 1, tooShort: 1, withClock: 1, positions: 21 });
    expect(c.filteredOut).toBe(5);
    expect(c.enter + c.tooShort + c.filteredOut + c.exist).toBe(7);
  });

  it('os meses do arquivo vêm em ordem', () => {
    expect(monthsOfFile(new Library().preview(arquivo))).toEqual(['2026-01', '2026-02', '2026-03']);
  });

  it('o importador aplica o mesmo filtro e o número que a prévia mostra é o que entra', async () => {
    const b = new Library();
    const filtro = { timeControls: ['300+0', '600+0'], minMoves: 5, from: '2026-02' };
    const previsto = count(b.preview(arquivo), filtro);
    const r = await b.importTextAsync(arquivo, { filter: filtro });
    expect(r.added).toBe(previsto.enter);
    expect(r.tooShort).toBe(previsto.tooShort);
    expect(r.filteredOut).toBe(previsto.filteredOut);
    expect(b.size).toBe(previsto.enter);
  });

  it('reimportar com a prévia não refaz o que já existe', async () => {
    const b = new Library();
    await b.importTextAsync(arquivo);
    const c = count(b.preview(arquivo), {});
    expect(c).toMatchObject({ enter: 0, exist: 7 });
    expect(passes(b.preview(arquivo)[0]!, {})).toBe(false);
  });

  it('escreve o ritmo como se lê no xadrez', () => {
    expect(controlLabel('300+0')).toBe('5+0');
    expect(controlLabel('180+2')).toBe('3+2');
    expect(controlLabel('45+0')).toBe('45s+0');
    expect(controlLabel('1/86400')).toBeUndefined();
    expect(controlLabel(NO_PACE)).toBeUndefined();
  });

  it('lê os dias por lance de um ritmo por correspondência', () => {
    expect(correspondenceDays('1/86400')).toBe(1);
    expect(correspondenceDays('1/259200')).toBe(3);
    expect(correspondenceDays('1/604800')).toBe(7);
    expect(correspondenceDays('40/7200')).toBeUndefined();
    expect(correspondenceDays('1/3600')).toBeUndefined();
    expect(correspondenceDays('300+3')).toBeUndefined();
    expect(correspondenceDays(NO_PACE)).toBeUndefined();
  });
});
