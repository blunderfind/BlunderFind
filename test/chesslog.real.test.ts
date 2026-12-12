import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readChessLogBackup } from '../src/core/chesslog';
import { detailGame } from '../src/core/gameDetail';
import { createTranslator, say } from '../src/core/i18n';
import { aggregate, diagnose, filterGames, gameFromSummary, type ProfileGame } from '../src/core/profile';
import { summarizeGame } from '../src/core/report';

/**
 * Runs the basic summary (from the PGN's [%eval]) on all the games of a real ChessLog backup. It only runs if you
 * point to the file:  BLUNDERFIND_BACKUP=C:\...\chesslog-backup-2026-10-30.json npm test
 */
const arquivo = process.env['BLUNDERFIND_BACKUP'];

describe.skipIf(!arquivo)('resumo básico com um backup real do ChessLog', () => {
  it('resume as partidas sem quebrar e dá uma leitura geral', () => {
    const backup = readChessLogBackup(readFileSync(arquivo!, 'utf8'));
    const meus = backup.myNames.length ? backup.myNames : ['Manoale62'];
    let total = 0;
    let comResumo = 0;
    let falhas = 0;
    const perdas: number[] = [];
    const precisoes: number[] = [];
    let derrotas = 0;
    let vitorias = 0;
    let empates = 0;
    let matesMeus = 0;
    let vantagensPerdidas = 0;
    const porFase: number[][] = [[], [], [], []];

    for (const jogo of Object.values(backup.games)) {
      total++;
      let d;
      try {
        d = detailGame(String(jogo.pgn));
      } catch {
        falhas++;
        continue;
      }
      const brancas = d.headers['White'] ?? '?';
      const pretas = d.headers['Black'] ?? '?';
      const r = summarizeGame(d, { white: brancas, black: pretas }, meus);
      if (!r || !r.me) continue;
      comResumo++;
      const eu = r.me === 'white' ? r.white : r.black;
      if (eu.avgLoss !== null) perdas.push(eu.avgLoss);
      if (eu.accuracy !== null) precisoes.push(eu.accuracy);
      if (eu.result === 'loss') derrotas++;
      if (eu.result === 'win') vitorias++;
      if (eu.result === 'draw') empates++;
      matesMeus += eu.missedMates.length;
      if (eu.unconvertedAdvantage) vantagensPerdidas++;
      eu.phases.forEach((f, i) => {
        if (f.avgLoss !== null) porFase[i]!.push(f.avgLoss);
      });
    }

    const media = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
    console.log(`\nPartidas no backup: ${total} | suas, com resumo: ${comResumo} | PGN que não abriu: ${falhas}`);
    console.log(`Resultado: ${vitorias} vitórias, ${empates} empates, ${derrotas} derrotas`);
    console.log(`Perda média por lance: ${media(perdas)} cp | precisão média estimada: ${(precisoes.reduce((a, b) => a + b, 0) / (precisoes.length || 1)).toFixed(1)}%`);
    console.log(`Perda média por fase (lances 1-10 / 11-20 / 21-30 / 31+): ${porFase.map((f) => media(f)).join(' / ')} cp`);
    console.log(`Mates deixados escapar: ${matesMeus} | partidas com vantagem (+3) não convertida: ${vantagensPerdidas}`);

    expect(falhas).toBe(0);
    expect(comResumo).toBeGreaterThan(total * 0.9);
  }, 120_000);

  it('o diagnóstico acha o BASE do perfil', () => {
    const backup = readChessLogBackup(readFileSync(arquivo!, 'utf8'));
    const meus = backup.myNames.length ? backup.myNames : ['Manoale62'];
    const partidas: ProfileGame[] = [];
    for (const [id, jogo] of Object.entries(backup.games)) {
      const d = detailGame(String(jogo.pgn));
      const r = summarizeGame(d, { white: d.headers['White'] ?? '?', black: d.headers['Black'] ?? '?' }, meus);
      const origem = /lichess\.org/.test(d.headers['Site'] ?? '') ? 'lichess' : 'lucas';
      const p = r ? gameFromSummary(id, d, r, origem, false) : null;
      if (p) partidas.push(p);
    }
    const filtradas = filterGames(partidas, {});
    const a = aggregate(filtradas);
    const diag = diagnose(filtradas, a);
    console.log(`\nPartidas no perfil: ${a.n} | aproveitamento ${a.scoreRate}%`);
    console.log(`BASE: [${diag.base?.id}] ${diag.base?.title} -> ${diag.base?.number} (${diag.base?.caption}) | ${diag.base?.percent}% | ${diag.base?.severity}`);
    console.log(`  ${diag.base?.sentence}`);
    for (const o of diag.others) console.log(`Outro: [${o.id}] ${o.title} -> ${o.number} | ${o.games} partidas (${o.percent}%)`);
    console.log(`De que são feitos os ${a.lossesByOneMove} erros únicos: ` + a.mistakeTypes.map((t) => `${t.label} = ${t.n} (${t.percent}%)`).join(' | '));
    const exemplos = filtradas.filter((p) => p.lossByOneMove && p.decisive?.mistakeType).slice(0, 4);
    for (const p of exemplos) console.log(`  ex.: ${p.decisive!.number}${p.decisive!.san} -> ${p.decisive!.mistakeType!.tag}: ${say(createTranslator('pt'), p.decisive!.mistakeType!.reason)}`);
    console.log(`Conversão de vantagem: ${a.advantage.won} de ${a.advantage.games} (${a.advantage.rate}%)`);
    console.log('Aberturas mais jogadas:');
    for (const l of a.openings.slice(0, 6)) console.log(`  ${l.color} ${l.name}: ${l.games} jogos, ${l.wins}V ${l.draws}E ${l.losses}D`);
    console.log('Por mês: ' + a.porMes.map((m) => `${m.month}(${m.games}j, ${m.avgLoss}cp, ${m.scoreRate}%)`).join(' '));
    console.log(`Ritmo: ${a.pace.fast} de ${a.pace.measured} lances com relógio foram rápidos (<4 s) = ${Math.round((a.pace.fast / (a.pace.measured || 1)) * 100)}%; erros graves: ${a.pace.blunders}, dos quais rápidos: ${a.pace.fastBlunders} = ${Math.round((a.pace.fastBlunders / (a.pace.blunders || 1)) * 100)}%`);
    expect(diag.sufficient).toBe(true);
    expect(diag.base).not.toBeNull();
  }, 120_000);

  it('hipótese "as peças não jogam em equipe": peças que ainda não saíram de casa no lance 10', () => {
    const backup = readChessLogBackup(readFileSync(arquivo!, 'utf8'));
    const meus = backup.myNames.length ? backup.myNames : ['Manoale62'];
    const CASAS: Record<'white' | 'black', string[]> = { white: ['b1', 'g1', 'c1', 'f1'], black: ['b8', 'g8', 'c8', 'f8'] };
    const grupos: Record<string, number[]> = { vitoria: [], empate: [], derrota: [] };
    const damaCedo: Record<string, number[]> = { vitoria: [], empate: [], derrota: [] };
    const semRoque: Record<string, number[]> = { vitoria: [], empate: [], derrota: [] };
    for (const jogo of Object.values(backup.games)) {
      const d = detailGame(String(jogo.pgn));
      const euBrancas = meus.includes(d.headers['White'] ?? '');
      const euPretas = meus.includes(d.headers['Black'] ?? '');
      if (euBrancas === euPretas) continue;
      const lado = euBrancas ? 'white' : 'black';
      const r = d.headers['Result'];
      const res = r === '1/2-1/2' ? 'draw' : (r === '1-0') === euBrancas ? 'win' : 'loss';
      const meusLances = d.moves.filter((l) => l.side === lado);
      if (meusLances.length < 10) continue; // game too short for this calculation
      const fen = meusLances[9]!.fen; // position after my 10th move
      const campos = fen.split(' ')[0]!.split('/');
      const peca = (casa: string) => {
        const col = casa.charCodeAt(0) - 97;
        const linha = campos[8 - Number(casa[1])]!;
        let i = 0;
        for (const c of linha) {
          if (/\d/.test(c)) i += Number(c);
          else {
            if (i === col) return c;
            i++;
          }
        }
        return '';
      };
      const iniciais = lado === 'white' ? ['N', 'N', 'B', 'B'] : ['n', 'n', 'b', 'b'];
      const emCasa = CASAS[lado].filter((c, i) => peca(c) === iniciais[i]).length;
      grupos[res]!.push(emCasa);
      // queen that left before my 6th move
      const casaDama = lado === 'white' ? 'd1' : 'd8';
      const dama = lado === 'white' ? 'Q' : 'q';
      damaCedo[res]!.push(peca(casaDama) === dama || meusLances[5] === undefined ? 0 : 1);
      // king has not castled yet (the king left home only if it castled or moved)
      const casaRei = lado === 'white' ? 'e1' : 'e8';
      semRoque[res]!.push(peca(casaRei) === (lado === 'white' ? 'K' : 'k') ? 1 : 0);
    }
    const m = (xs: number[]) => (xs.length ? (xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(2) : '-');
    const p = (xs: number[]) => (xs.length ? `${Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 100)}%` : '-');
    console.log('\nNo seu 10.º lance, quantas das 4 peças leves (2 cavalos + 2 bispos) ainda estão em casa (média):');
    for (const k of ['win', 'draw', 'loss']) console.log(`  ${k}: ${m(grupos[k]!)} (${grupos[k]!.length} partidas)`);
    console.log('Dama já fora de casa antes do 6.º lance:');
    for (const k of ['win', 'draw', 'loss']) console.log(`  ${k}: ${p(damaCedo[k]!)}`);
    console.log('Rei ainda em casa (sem roque) no 10.º lance:');
    for (const k of ['win', 'draw', 'loss']) console.log(`  ${k}: ${p(semRoque[k]!)}`);
    expect(grupos['loss']!.length).toBeGreaterThan(50);
  }, 120_000);
});
