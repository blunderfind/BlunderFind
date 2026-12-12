import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PROFILE_VERSION, type ProfileGame } from './profile';

/**
 * The profile's on-disk cache. Computing each game's record (rebuilding the moves, applying the analysis, classifying
 * the mistake) costs about 0.1 s per game: with more than a thousand games, minutes. Saving the result avoids redoing
 * that every time the program opens. Each record is valid for the key that describes it (game, analysis, clocks, your
 * names); when something changes, the key changes and only that game is recomputed. If the way the record is built
 * changes, `VERSAO_PERFIL` goes up and the old cache is discarded.
 */

interface Arquivo {
  version: number;
  records: Record<string, ProfileGame | null>;
}

/**
 * Reads the cache; a missing, damaged or other-version file counts as an empty cache (the profile will just be
 * recomputed).
 */
export function readProfileCache(caminho: string | undefined): Map<string, ProfileGame | null> {
  const mapa = new Map<string, ProfileGame | null>();
  if (!caminho || !existsSync(caminho)) return mapa;
  try {
    const dados = JSON.parse(readFileSync(caminho, 'utf8')) as Arquivo;
    if (dados.version !== PROFILE_VERSION || typeof dados.records !== 'object' || dados.records === null) return mapa;
    for (const [chave, registro] of Object.entries(dados.records)) mapa.set(chave, registro);
  } catch {
    // damaged cache: start over
  }
  return mapa;
}

/** Writes the cache in one go (to a temporary file, then swaps, so a cut in the middle does not ruin the old one). */
export function writeProfileCache(caminho: string | undefined, mapa: Map<string, ProfileGame | null>): void {
  if (!caminho) return;
  const dados: Arquivo = { version: PROFILE_VERSION, records: Object.fromEntries(mapa) };
  try {
    mkdirSync(dirname(caminho), { recursive: true });
    writeFileSync(`${caminho}.tmp`, JSON.stringify(dados), 'utf8');
    renameSync(`${caminho}.tmp`, caminho);
  } catch {
    // no disk space or no permission: the profile keeps working, it just is not saved
  }
}
