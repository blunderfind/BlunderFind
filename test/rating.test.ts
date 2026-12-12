import { describe, expect, it } from 'vitest';
import type { ProfileGame } from '../src/core/profile';
import { WINDOW_VARIATION, MIN_RATING, ratingsByPace, paceOfControl } from '../src/core/rating';

const jogo = (extra: Partial<ProfileGame>): ProfileGame => ({ id: 'x', date: '2026.10.01', origin: 'lichess', timeControl: '600+0', myElo: 1000, fromFen: false, ...extra }) as ProfileGame;
const serie = (n: number, f: (i: number) => Partial<ProfileGame>): ProfileGame[] =>
  Array.from({ length: n }, (_, i) => jogo({ id: String(i), date: `2026.10.${String(1 + Math.floor(i / 10)).padStart(2, '0')}`, utcTime: `${String(i % 10).padStart(2, '0')}:00:00`, ...f(i) }));

describe('ritmoDoControle', () => {
  it('usa a regra do Lichess: base + 40 × incremento', () => {
    expect(paceOfControl('60+0')).toBe('bullet');
    expect(paceOfControl('180+0')).toBe('blitz');
    expect(paceOfControl('300+0')).toBe('blitz');
    expect(paceOfControl('600+0')).toBe('rapid');
    expect(paceOfControl('600+6')).toBe('rapid');
    expect(paceOfControl('900+10')).toBe('rapid');
    expect(paceOfControl('1800+0')).toBe('classical');
  });
  it('sem controle legível ou ultrabullet, não tem ritmo', () => {
    expect(paceOfControl(undefined)).toBeUndefined();
    expect(paceOfControl('-')).toBeUndefined();
    expect(paceOfControl('15+0')).toBeUndefined();
  });
});

describe('ratingsPorRitmo', () => {
  it('o rating atual é o da última partida (data e hora), não o maior nem o da lista', () => {
    const r = ratingsByPace(serie(40, (i) => ({ myElo: 1500 - i * 10 })).reverse());
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ origin: 'lichess', pace: 'rapid', current: 1110, games: 40 });
  });

  it('a variação compara com a partida de 30 jogos atrás', () => {
    const r = ratingsByPace(serie(40, (i) => ({ myElo: 1000 + i })))[0]!;
    expect(r.current).toBe(1039);
    expect(r.antes).toBe(1039 - WINDOW_VARIATION);
  });

  it('com poucos jogos não há variação, e abaixo do mínimo o ritmo nem aparece', () => {
    expect(ratingsByPace(serie(MIN_RATING, () => ({})))[0]?.antes).toBeUndefined();
    expect(ratingsByPace(serie(MIN_RATING - 1, () => ({})))).toEqual([]);
  });

  it('separa por site e por ritmo, sem misturar escalas, do mais jogado para o menos', () => {
    const r = ratingsByPace([
      ...serie(25, () => ({ timeControl: '300+0', myElo: 1100 })),
      ...serie(30, () => ({ timeControl: '600+0', myElo: 900 })),
      ...serie(22, () => ({ timeControl: '600+0', origin: 'chesscom', myElo: 1300 })),
    ]);
    expect(r.map((x) => `${x.origin}/${x.pace}/${x.current}`)).toEqual(['lichess/rapid/900', 'lichess/blitz/1100', 'chesscom/rapid/1300']);
  });

  it('ignora treino a partir de posição, partidas sem rating, sem ritmo e de origens sem escala própria', () => {
    const lixo = [
      ...serie(30, () => ({ fromFen: true })),
      ...serie(30, () => ({ myElo: undefined })),
      ...serie(30, () => ({ timeControl: undefined })),
      ...serie(30, () => ({ origin: 'lucas' })),
    ];
    expect(ratingsByPace(lixo)).toEqual([]);
  });
});
