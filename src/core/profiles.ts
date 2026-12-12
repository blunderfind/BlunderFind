import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Profiles: separate workspaces (games, analyses, notes, "my names") so that, for example, the games of a book can be
 * studied without mixing into the statistics of your own games. The "main" profile is the data folder itself, exactly
 * where the app always kept its files, so nothing has to be moved; every other profile lives in its own sub-folder.
 * Engines and the language settings are shared by all profiles.
 */

export const MAIN_PROFILE = 'main';
const MAX_NAME = 40;

export interface ProfileInfo {
  id: string;
  name: string;
}

/** What the screen shows: every profile with how many games it holds. */
export interface ProfileListItem extends ProfileInfo {
  games: number;
}

export interface ProfilesView {
  current: string;
  profiles: ProfileListItem[];
}

export interface ProfilesState {
  current: string;
  profiles: ProfileInfo[];
}

interface FileShape {
  version: 1;
  current: string;
  profiles: ProfileInfo[];
}

/** Letters, digits and dashes only: the name of a folder that is safe on every system. */
export function slugOf(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  return s || 'profile';
}

export const cleanName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

export class ProfileRegistry {
  private data: FileShape;

  constructor(private readonly root: string) {
    this.data = this.read();
  }

  private get file(): string {
    return join(this.root, 'profiles.json');
  }

  private read(): FileShape {
    const base: FileShape = { version: 1, current: MAIN_PROFILE, profiles: [{ id: MAIN_PROFILE, name: 'Main' }] };
    if (!existsSync(this.file)) return base;
    try {
      const j = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<FileShape>;
      const lista = Array.isArray(j.profiles) ? j.profiles.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string') : [];
      if (!lista.some((p) => p.id === MAIN_PROFILE)) lista.unshift(base.profiles[0]!);
      const current = typeof j.current === 'string' && lista.some((p) => p.id === j.current) ? j.current : MAIN_PROFILE;
      return { version: 1, current, profiles: lista };
    } catch {
      return base; // a corrupted registry never hides the main data
    }
  }

  private write(): void {
    mkdirSync(this.root, { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2), 'utf8');
    renameSync(`${this.file}.tmp`, this.file);
  }

  state(): ProfilesState {
    return { current: this.data.current, profiles: this.data.profiles.map((p) => ({ ...p })) };
  }

  /** The folder with the profile's files (the data folder itself for the main profile). */
  dir(id: string = this.data.current): string {
    return id === MAIN_PROFILE ? this.root : join(this.root, 'profiles', id);
  }

  /** Creates a profile and makes it the current one. A repeated name gets a number. */
  create(name: string): ProfileInfo {
    const nome = cleanName(name);
    if (!nome) throw new Error('empty name');
    const base = slugOf(nome);
    let id = base === MAIN_PROFILE ? `${base}-2` : base;
    for (let n = 2; this.data.profiles.some((p) => p.id === id); n++) id = `${base}-${n}`;
    const info = { id, name: nome };
    this.data.profiles.push(info);
    this.data.current = id;
    mkdirSync(this.dir(id), { recursive: true });
    this.write();
    return { ...info };
  }

  setCurrent(id: string): void {
    if (!this.data.profiles.some((p) => p.id === id)) throw new Error('unknown profile');
    this.data.current = id;
    this.write();
  }

  rename(id: string, name: string): void {
    const nome = cleanName(name);
    const p = this.data.profiles.find((x) => x.id === id);
    if (!p || !nome) throw new Error('invalid rename');
    p.name = nome;
    this.write();
  }

  /** Deletes a profile and its folder. The main profile can never be deleted. */
  delete(id: string): void {
    if (id === MAIN_PROFILE) throw new Error('the main profile cannot be deleted');
    const i = this.data.profiles.findIndex((p) => p.id === id);
    if (i < 0) return;
    this.data.profiles.splice(i, 1);
    if (this.data.current === id) this.data.current = MAIN_PROFILE;
    this.write();
    rmSync(this.dir(id), { recursive: true, force: true });
  }

  /** "My names" of a profile other than the main one (the main profile keeps them in the settings file). */
  names(id: string): string[] {
    try {
      const j = JSON.parse(readFileSync(join(this.dir(id), 'names.json'), 'utf8')) as { myNames?: unknown };
      return Array.isArray(j.myNames) ? j.myNames.filter((n): n is string => typeof n === 'string') : [];
    } catch {
      return [];
    }
  }

  setNames(id: string, names: string[]): string[] {
    const limpos = [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, 20);
    mkdirSync(this.dir(id), { recursive: true });
    writeFileSync(join(this.dir(id), 'names.json'), JSON.stringify({ myNames: limpos }, null, 2), 'utf8');
    return limpos;
  }
}
