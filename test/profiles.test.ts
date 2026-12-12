import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanName, MAIN_PROFILE, ProfileRegistry, slugOf } from '../src/core/profiles';

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'blunderfind-prof-'));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe('ProfileRegistry', () => {
  it('starts with only the main profile, living in the data folder itself (nothing is moved)', () => {
    const r = new ProfileRegistry(raiz);
    expect(r.state()).toEqual({ current: MAIN_PROFILE, profiles: [{ id: MAIN_PROFILE, name: 'Main' }] });
    expect(r.dir()).toBe(raiz);
  });

  it('creates a profile in its own folder, makes it current and remembers it after reopening', () => {
    const r = new ProfileRegistry(raiz);
    const p = r.create('Análise 1');
    expect(p.id).toBe('analise-1');
    expect(r.dir(p.id)).toBe(join(raiz, 'profiles', 'analise-1'));
    expect(existsSync(r.dir(p.id))).toBe(true);
    const outra = new ProfileRegistry(raiz);
    expect(outra.state().current).toBe('analise-1');
    expect(outra.state().profiles.map((x) => x.name)).toEqual(['Main', 'Análise 1']);
  });

  it('a repeated name gets a number, and "main" cannot be taken', () => {
    const r = new ProfileRegistry(raiz);
    expect(r.create('Livro').id).toBe('livro');
    expect(r.create('Livro').id).toBe('livro-2');
    expect(r.create('main').id).toBe('main-2');
  });

  it('switches, renames and deletes (the folder goes away; the main profile is protected)', () => {
    const r = new ProfileRegistry(raiz);
    const p = r.create('Livro');
    writeFileSync(join(r.dir(p.id), 'biblioteca.json'), '{}');
    r.setCurrent(MAIN_PROFILE);
    expect(r.state().current).toBe(MAIN_PROFILE);
    r.rename(p.id, '  Game   Changer ');
    expect(r.state().profiles.find((x) => x.id === p.id)?.name).toBe('Game Changer');
    expect(() => r.delete(MAIN_PROFILE)).toThrow();
    r.delete(p.id);
    expect(existsSync(r.dir(p.id))).toBe(false);
    expect(r.state().profiles.map((x) => x.id)).toEqual([MAIN_PROFILE]);
  });

  it('deleting the current profile goes back to the main one', () => {
    const r = new ProfileRegistry(raiz);
    const p = r.create('Teste');
    r.delete(p.id);
    expect(r.state().current).toBe(MAIN_PROFILE);
  });

  it('keeps "my names" per profile', () => {
    const r = new ProfileRegistry(raiz);
    const p = r.create('Kaissa');
    expect(r.names(p.id)).toEqual([]);
    expect(r.setNames(p.id, [' Kaissa ', 'Kaissa', 'Chaos', ''])).toEqual(['Kaissa', 'Chaos']);
    expect(new ProfileRegistry(raiz).names(p.id)).toEqual(['Kaissa', 'Chaos']);
  });

  it('a corrupted or missing registry falls back to the main profile, never hiding the main data', () => {
    writeFileSync(join(raiz, 'profiles.json'), '{ not json');
    expect(new ProfileRegistry(raiz).state().current).toBe(MAIN_PROFILE);
    mkdirSync(raiz, { recursive: true });
    writeFileSync(join(raiz, 'profiles.json'), JSON.stringify({ version: 1, current: 'gone', profiles: [{ id: 'x', name: 'X' }] }));
    const s = new ProfileRegistry(raiz).state();
    expect(s.current).toBe(MAIN_PROFILE);
    expect(s.profiles.map((p) => p.id)).toEqual([MAIN_PROFILE, 'x']);
    expect(readFileSync(join(raiz, 'profiles.json'), 'utf8')).toContain('"gone"'); // reading does not rewrite the file
  });
});

describe('names', () => {
  it('slugOf makes a safe folder name', () => {
    expect(slugOf('Análise nº 1!')).toBe('analise-no-1');
    expect(slugOf('???')).toBe('profile');
    expect(slugOf('../../etc')).toBe('etc');
  });

  it('cleanName trims, collapses spaces and limits the length', () => {
    expect(cleanName('  a   b ')).toBe('a b');
    expect(cleanName('x'.repeat(100))).toHaveLength(40);
  });
});
