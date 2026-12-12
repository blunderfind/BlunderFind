import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrateFromOldFolder } from '../src/core/dataMigration';

let raiz: string;
let velha: string;
let nova: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'blunderfind-mig-'));
  velha = join(raiz, 'manoale-chess');
  nova = join(raiz, 'blunderfind');
  mkdirSync(join(velha, 'analises'), { recursive: true });
  writeFileSync(join(velha, 'analises', 'a.json'), '{"versao":1}');
  writeFileSync(join(velha, 'biblioteca.json'), '{"partidas":[]}');
  writeFileSync(join(velha, 'config.json'), '{"meusNomes":["Eu"]}');
  mkdirSync(join(velha, 'Cache'), { recursive: true }); // Chromium cache: not carried over
  writeFileSync(join(velha, 'perfil-cache.json'), '{}');
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe('migrateFromOldFolder', () => {
  it('copies the data to the new folder and leaves the old one untouched', () => {
    expect(migrateFromOldFolder(velha, nova).sort()).toEqual(['analises', 'biblioteca.json', 'config.json']);
    expect(readFileSync(join(nova, 'analises', 'a.json'), 'utf8')).toBe('{"versao":1}');
    expect(readFileSync(join(nova, 'config.json'), 'utf8')).toBe('{"meusNomes":["Eu"]}');
    expect(existsSync(join(nova, 'Cache'))).toBe(false);
    expect(existsSync(join(nova, 'perfil-cache.json'))).toBe(false);
    expect(existsSync(join(velha, 'biblioteca.json'))).toBe(true); // still there, as a backup
  });

  it('does nothing when the new folder already has data (never overwrites)', () => {
    mkdirSync(nova, { recursive: true });
    writeFileSync(join(nova, 'config.json'), '{"myNames":["Novo"]}');
    expect(migrateFromOldFolder(velha, nova)).toEqual([]);
    expect(readFileSync(join(nova, 'config.json'), 'utf8')).toBe('{"myNames":["Novo"]}');
    expect(existsSync(join(nova, 'biblioteca.json'))).toBe(false);
  });

  it('does nothing when there is no old folder (a fresh install)', () => {
    expect(migrateFromOldFolder(join(raiz, 'nao-existe'), nova)).toEqual([]);
    expect(existsSync(nova)).toBe(false);
  });
});
