/**
 * Builds assets/exemplos.blunderfind: the example games that come with the program.
 * Usage:  npm run examples [data-folder]   (default: the app's data folder on this computer)
 *
 * Reads the games chosen in scripts/examples-ids.json from the builder's library, hides the opponents, removes
 * everything that leads back to the original game (address, code, time) and carries along the analysis and the
 * clocks. Your own name stays. The games come out marked with BlunderFindExample, which keeps them out of the
 * statistics.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ArmazemAnalises } from '../src/core/analysis';
import { ArmazemComplementos } from '../src/core/extras';
import { Biblioteca, CABECALHO_EXEMPLO } from '../src/core/library';
import { lerPartida, separar } from '../src/core/pgn';
import { FORMATO, serializar, type Pacote } from '../src/core/portability';
import type { AnaliseSalva } from '../src/core/analysis';
import type { Complementos } from '../src/core/extras';

interface Escolha {
  id: string;
  categoria: string;
}

/** Only these headers survive: the rest (Site, Link, GameId, UTCTime, rating changes...) identifies the game. */
const MANTIDOS = ['Event', 'Date', 'Round', 'White', 'Black', 'Result', 'WhiteElo', 'BlackElo', 'TimeControl', 'Termination', 'ECO', 'Opening', 'Variant'];

const dados = process.argv[2] ?? join(process.env['APPDATA'] ?? '', 'manoale-chess');
const saida = join(__dirname, '..', 'assets', 'exemplos.blunderfind');
const escolhas = JSON.parse(readFileSync(join(__dirname, '..', 'scripts', 'examples-ids.json'), 'utf8')) as Escolha[];
const meusNomes = (JSON.parse(readFileSync(join(dados, 'config.json'), 'utf8')) as { meusNomes?: string[] }).meusNomes ?? [];
const sou = (nome: string): boolean => meusNomes.some((n) => n.toLowerCase() === nome.toLowerCase());

const biblioteca = new Biblioteca(join(dados, 'biblioteca.json'));
const analises = new ArmazemAnalises(join(dados, 'analises'));
const complementos = new ArmazemComplementos(join(dados, 'complementos.json'));

const pacote: Pacote = {
  formato: FORMATO,
  versao: 1,
  criadoEm: new Date().toISOString(),
  pgns: [],
  etiquetas: [],
  anotacoes: {},
  analises: {},
  complementos: {},
  config: {},
  prefsTela: {},
};

const escapar = (v: string): string => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

for (const [i, { id, categoria }] of escolhas.entries()) {
  const original = biblioteca.obter(id);
  if (!original) throw new Error(`partida ${id} não está na biblioteca de ${dados}`);
  const { cab, lances } = separar(original.pgn);
  const adversario = `Opponent ${String(i + 1).padStart(2, '0')}`;
  const novo: Record<string, string> = {};
  for (const k of MANTIDOS) if (cab[k]) novo[k] = cab[k];
  novo['Event'] = (novo['Event'] ?? 'Rated game').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim() || 'Rated game';
  novo['Site'] = 'BlunderFind example';
  if (novo['White'] && !sou(novo['White'])) novo['White'] = adversario;
  if (novo['Black'] && !sou(novo['Black'])) novo['Black'] = adversario;
  novo[CABECALHO_EXEMPLO] = categoria;
  const ordem = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result', ...MANTIDOS.slice(6), CABECALHO_EXEMPLO];
  const cabecalho = [...new Set(ordem)].filter((k) => novo[k] !== undefined).map((k) => `[${k} "${escapar(novo[k]!)}"]`);
  const pgn = `${cabecalho.join('\n')}\n\n${lances}\n`;

  const idNovo = lerPartida(pgn).id; // the id depends on the header: the analysis and the clocks move to the new id
  pacote.pgns.push(pgn);
  const analise: AnaliseSalva | undefined = analises.obter(id);
  if (!analise) throw new Error(`a partida ${id} (${categoria}) não tem análise`);
  pacote.analises[idNovo] = analise;
  const comp: Complementos | undefined = complementos.obter(id);
  if (comp) pacote.complementos[idNovo] = comp;
}

mkdirSync(dirname(saida), { recursive: true });
const bytes = serializar(pacote);
writeFileSync(saida, bytes);
process.stdout.write(`${pacote.pgns.length} partidas, ${Object.keys(pacote.analises).length} análises, ${Object.keys(pacote.complementos).length} com relógio, ${(bytes.length / 1024).toFixed(0)} KB -> ${saida}\n`);
