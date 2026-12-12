import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** What lives in the data folder and is carried over from the folder of the old app name (the profile cache is recomputed). */
const ENTRIES = ['analises', 'anotacoes.json', 'biblioteca.json', 'complementos.json', 'config.json', 'janela.json', 'motores.json', 'profiles.json', 'profiles'];

/**
 * The app used to keep its data in a folder named after its old name. When the new folder has none of the data yet, the
 * old one is COPIED over (never moved: it stays untouched as a backup). Files already in the new folder are never
 * overwritten. Returns what was copied.
 */
export function migrateFromOldFolder(oldDir: string, newDir: string): string[] {
  if (!existsSync(oldDir) || ENTRIES.some((e) => existsSync(join(newDir, e)))) return [];
  const copied: string[] = [];
  for (const e of ENTRIES) {
    const from = join(oldDir, e);
    if (!existsSync(from)) continue;
    mkdirSync(newDir, { recursive: true });
    cpSync(from, join(newDir, e), { recursive: true, errorOnExist: true, force: false });
    copied.push(e);
  }
  return copied;
}
