import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { BASE_TAGS } from './defaultTags';
import { fromLegacy } from './legacyKeys';

/** The user's notes about a game (coming from ChessLog or made in the app). */
export interface Annotation {
  /** names of the labels applied (the 9 from ChessLog and any the user creates) */
  tags: string[];
  notes: string;
  /** Take Take Take summary pasted by the user */
  ttt?: { link: string; text: string };
  /** comments per move, by half-move number (1 = first move) */
  comments?: Record<string, string>;
  /** highlight colors per move (e.g. "#FF765B"), by half-move number */
  marks?: Record<string, string>;
  /** notes other people wrote about this game, by half-move (0 = the whole game): "Ana: text", one per line */
  friendNotes?: Record<string, string>;
  /** variations the user played on the board, with their own explanation */
  variations?: UserVariation[];
}

export interface UserVariation {
  /** half-move of the game after which the variation starts (0 = the initial position) */
  ply: number;
  /** moves in UCI form ("g1f3"), both sides */
  moves: string[];
  text: string;
}

export interface Tag {
  name: string;
  description: string;
}

interface Arquivo {
  version: 1;
  tags: Tag[];
  games: Record<string, Annotation>;
}

/** The 9 ChessLog labels, with the same descriptions. */
export const DEFAULT_TAGS: Tag[] = BASE_TAGS.map(({ name: name, description: description }) => ({ name: name, description: description }));

export const emptyAnnotation = (): Annotation => ({ tags: [], notes: '' });

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

function clearMap(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const mapa: Record<string, string> = {};
  for (const [k, valor] of Object.entries(v as Record<string, unknown>)) {
    if (typeof valor === 'string' && valor.trim() !== '') mapa[k] = valor;
  }
  return Object.keys(mapa).length ? mapa : undefined;
}

function clearVariations(v: unknown): UserVariation[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const list: UserVariation[] = [];
  for (const item of v as unknown[]) {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const ply = o['ply'];
    const moves = Array.isArray(o['moves']) ? (o['moves'] as unknown[]) : [];
    if (typeof ply !== 'number' || !Number.isInteger(ply) || ply < 0 || (moves.length === 0 && !text(o['text']).trim())) continue;
    if (!moves.every((m) => typeof m === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))) continue;
    list.push({ ply, moves: moves as string[], text: text(o['text']) });
  }
  return list.length ? list : undefined;
}

/** The same start and the same moves: one variation, not two. */
function joinVariations(mine: UserVariation[] = [], theirs: UserVariation[] = []): UserVariation[] {
  // with no moves, the explanation is what tells two entries apart
  const key = (v: UserVariation): string => `${v.ply} ${v.moves.join(' ') || v.text}`;
  const seen = new Set(mine.map(key));
  return [...mine, ...theirs.filter((v) => !seen.has(key(v)))];
}

/** Accepts anything (from disk, from the UI or from a backup) and returns a valid annotation. */
export function normalizeAnnotation(a: unknown): Annotation {
  const o = (a && typeof a === 'object' ? a : {}) as Record<string, unknown>;
  const tags = Array.isArray(o['tags']) ? [...new Set(o['tags'].map((e) => text(e).trim()).filter(Boolean))] : [];
  const ttt = o['ttt'] && typeof o['ttt'] === 'object' ? (o['ttt'] as Record<string, unknown>) : undefined;
  const link = text(ttt?.['link']);
  const t = text(ttt?.['text'] ?? ttt?.['text']);
  return {
    tags: tags,
    notes: text(o['notes'] ?? o['notes']),
    ...(link || t ? { ttt: { link, text: t } } : {}),
    ...(clearMap(o['comments']) ? { comments: clearMap(o['comments']) } : {}),
    ...(clearMap(o['marks']) ? { marks: clearMap(o['marks']) } : {}),
    ...(clearMap(o['friendNotes']) ? { friendNotes: clearMap(o['friendNotes']) } : {}),
    ...(clearVariations(o['variations']) ? { variations: clearVariations(o['variations']) } : {}),
  };
}

export const hasContent = (a: Annotation): boolean =>
  a.tags.length > 0 || a.notes.trim() !== '' || Boolean(a.ttt) || Boolean(a.comments) || Boolean(a.marks) || Boolean(a.friendNotes) || Boolean(a.variations);

/**
 * Merges what came from outside (`novo`) with what already exists (`atual`) without losing anything the user wrote:
 * labels are joined and the texts that already existed in the app take priority.
 */
export function mergeAnnotation(atual: Annotation | undefined, novo: Annotation): Annotation {
  if (!atual) return novo;
  return normalizeAnnotation({
    tags: [...atual.tags, ...novo.tags],
    notes: atual.notes.trim() ? atual.notes : novo.notes,
    ttt: atual.ttt ?? novo.ttt,
    comments: { ...novo.comments, ...atual.comments },
    marks: { ...novo.marks, ...atual.marks },
    friendNotes: { ...novo.friendNotes, ...atual.friendNotes },
    variations: joinVariations(atual.variations, novo.variations),
  });
}

/** The games' labels, notes and marks, stored in a JSON file (anotacoes.json). */
export class AnnotationStore {
  private etiquetasLista: Tag[] = DEFAULT_TAGS.map((e) => ({ ...e }));
  private games = new Map<string, Annotation>();

  constructor(private readonly caminho?: string) {
    if (caminho && existsSync(caminho)) {
      try {
        const dados = fromLegacy<Partial<Arquivo>>(JSON.parse(readFileSync(caminho, 'utf8')));
        if (Array.isArray(dados.tags) && dados.tags.length) {
          this.etiquetasLista = dados.tags
            .filter((e) => e && typeof e.name === 'string')
            .map((e) => ({ name: e.name, description: text(e.description) }));
        }
        for (const [id, a] of Object.entries(dados.games ?? {})) this.games.set(id, normalizeAnnotation(a));
      } catch {
        // corrupted file: start with the default labels and no annotations
      }
    }
  }

  tags(): Tag[] {
    return this.etiquetasLista.map((e) => ({ ...e }));
  }

  get(id: string): Annotation | undefined {
    return this.games.get(id);
  }

  allGames(): Map<string, Annotation> {
    return this.games;
  }

  /** Updates only the given fields (labels, notes...) and saves. An empty annotation disappears from the file. */
  save(id: string, parcial: Partial<Annotation>): Annotation {
    const current = this.games.get(id) ?? emptyAnnotation();
    const nova = normalizeAnnotation({ ...current, ...parcial });
    if (hasContent(nova)) this.games.set(id, nova);
    else this.games.delete(id);
    this.write();
    return nova;
  }

  /** Adds labels that are not in the list yet (keeps the descriptions already written). */
  addTags(novas: Tag[]): string[] {
    const adicionadas: string[] = [];
    for (const e of novas) {
      const nome = e.name.trim();
      if (!nome || this.etiquetasLista.some((x) => x.name === nome)) continue;
      this.etiquetasLista.push({ name: nome, description: e.description });
      adicionadas.push(nome);
    }
    return adicionadas;
  }

  /** Merges several annotations at once (import) and saves a single time. */
  mergeMany(novas: Map<string, Annotation>): number {
    let mudaram = 0;
    for (const [id, nova] of novas) {
      const antes = this.games.get(id);
      const depois = mergeAnnotation(antes, nova);
      if (hasContent(depois)) {
        this.games.set(id, depois);
        mudaram++;
      }
    }
    this.write();
    return mudaram;
  }

  /**
   * Moves the annotations to the new ids (after `Biblioteca.corrigirIds`); if the new id already has an annotation,
   * the one there takes priority.
   */
  renameIds(mudou: Map<string, string>): number {
    let movidas = 0;
    for (const [de, para] of mudou) {
      const antiga = this.games.get(de);
      if (!antiga) continue;
      this.games.delete(de);
      this.games.set(para, mergeAnnotation(this.games.get(para), antiga));
      movidas++;
    }
    if (movidas > 0) this.write();
    return movidas;
  }

  write(): void {
    if (!this.caminho) return;
    mkdirSync(dirname(this.caminho), { recursive: true });
    const dados: Arquivo = { version: 1, tags: this.etiquetasLista, games: Object.fromEntries(this.games) };
    writeFileSync(`${this.caminho}.tmp`, JSON.stringify(dados), 'utf8');
    renameSync(`${this.caminho}.tmp`, this.caminho);
  }
}
