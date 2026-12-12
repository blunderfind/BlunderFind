import { translatableError } from './i18n';
import { normalizeAnnotation, hasContent, type Annotation, type AnnotationStore, type Tag } from './annotations';
import type { ConfigFile } from './config';
import type { Library } from './library';
import { readGame, type ImportFailure } from './pgn';
import { fromLegacy } from './legacyKeys';

/** Imports the local ChessLog Backup (.json): games, labels, notes, Take Take Take, comments and marks. */

interface JogoChessLog {
  id?: string;
  pgn?: string;
  tags?: unknown;
  notes?: unknown;
  ttt?: unknown;
  pc?: unknown;
  mk?: unknown;
}

export interface ChessLogBackup {
  games: Record<string, JogoChessLog>;
  tags: string[];
  tagDesc: Record<string, string>;
  myNames: string[];
}

export interface ChessLogResult {
  /** partidas no backup */
  games: number;
  added: number;
  duplicates: number;
  failures: ImportFailure[];
  withTag: number;
  withNotes: number;
  withTakeTakeTake: number;
  withComments: number;
  newTags: string[];
  addedNames: string[];
}

/** Reads and validates the text of a ChessLog backup. Throws a clear message if it is not one. */
export function readChessLogBackup(texto: string): ChessLogBackup {
  let bruto: unknown;
  try {
    bruto = fromLegacy(JSON.parse(texto.replace(/^﻿/, '')));
  } catch {
    throw translatableError('err.chesslog_json');
  }
  const o = bruto as { games?: unknown; tags?: unknown; tagDesc?: unknown; myNames?: unknown } | null;
  if (!o || typeof o !== 'object' || !o.games || typeof o.games !== 'object') {
    throw translatableError('err.chesslog_format');
  }
  const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  return {
    games: o.games as Record<string, JogoChessLog>,
    tags: lista(o.tags),
    tagDesc: o.tagDesc && typeof o.tagDesc === 'object' ? (o.tagDesc as Record<string, string>) : {},
    myNames: lista(o.myNames),
  };
}

/** Annotation in the app's format from a ChessLog game (or undefined if it had nothing from the user). */
export function chessLogAnnotation(j: JogoChessLog): Annotation | undefined {
  const a = normalizeAnnotation({
    tags: j.tags,
    notes: j.notes,
    ttt: j.ttt,
    comments: j.pc,
    marks: j.mk,
  });
  return hasContent(a) ? a : undefined;
}

/**
 * Brings the backup into the app. The games enter the library (the same game is not duplicated) and the annotations
 * are linked by the game's id in the app. It never deletes or overwrites anything the user has already written here.
 */
export function importChessLog(
  texto: string,
  biblioteca: Library,
  anotacoes: AnnotationStore,
  config: ConfigFile,
): ChessLogResult {
  const backup = readChessLogBackup(texto);
  const pgns: string[] = [];
  const porId = new Map<string, Annotation>();
  const falhas: ImportFailure[] = [];
  let indice = 0;

  for (const game of Object.values(backup.games)) {
    indice++;
    const pgn = typeof game.pgn === 'string' ? game.pgn.trim() : '';
    if (!pgn) {
      falhas.push({ index: indice, reason: translatableError('err.chesslog_nopgn').message });
      continue;
    }
    try {
      const { id } = readGame(pgn); // only to know the game's id inside the app
      pgns.push(pgn);
      const a = chessLogAnnotation(game);
      if (a) porId.set(id, a);
    } catch (e) {
      falhas.push({ index: indice, reason: e instanceof Error ? e.message : translatableError('err.chesslog_read').message });
    }
  }

  const antes = biblioteca.size;
  const importadas = biblioteca.importText(pgns.join('\n\n'));
  falhas.push(...importadas.failures);

  const novasEtiquetas: Tag[] = backup.tags.map((name) => ({ name: name, description: backup.tagDesc[name] ?? '' }));
  const etiquetasNovas = anotacoes.addTags(novasEtiquetas);
  // labels used in the games but missing from the backup's list also have to exist
  const usadas = new Set([...porId.values()].flatMap((a) => a.tags));
  etiquetasNovas.push(...anotacoes.addTags([...usadas].map((name) => ({ name: name, description: '' }))));
  anotacoes.mergeMany(porId);

  const nomesAtuais = config.get().myNames;
  const nomesAdicionados = backup.myNames.filter((n) => !nomesAtuais.some((m) => m.toLowerCase() === n.toLowerCase()));
  if (nomesAdicionados.length) config.save({ myNames: [...nomesAtuais, ...nomesAdicionados] });

  const allGames = [...porId.values()];
  return {
    games: Object.keys(backup.games).length,
    added: biblioteca.size - antes,
    duplicates: pgns.length - (biblioteca.size - antes),
    failures: falhas,
    withTag: allGames.filter((a) => a.tags.length > 0).length,
    withNotes: allGames.filter((a) => a.notes.trim() !== '').length,
    withTakeTakeTake: allGames.filter((a) => a.ttt).length,
    withComments: allGames.filter((a) => a.comments).length,
    newTags: etiquetasNovas,
    addedNames: nomesAdicionados,
  };
}
