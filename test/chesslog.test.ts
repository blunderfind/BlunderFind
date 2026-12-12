import { mensagemEm } from './message';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AnnotationStore, DEFAULT_TAGS, mergeAnnotation, normalizeAnnotation } from '../src/core/annotations';
import { chessLogAnnotation, importChessLog, readChessLogBackup } from '../src/core/chesslog';
import { ConfigFile } from '../src/core/config';
import { Library } from '../src/core/library';
import { readGame } from '../src/core/pgn';

const PGN1 = `[Event "Rated Blitz game"]
[Site "https://lichess.org/AAAA1111"]
[Date "2026.10.01"]
[White "Manoale62"]
[Black "Rival1"]
[Result "0-1"]

1. e4 { [%eval 0.2] } e5 { [%eval 0.3] } 2. Qh5 { [%eval 0.1] } Nc6 3. Bc4 Nf6 4. Qxf7# 0-1`;

const PGN2 = `[Event "Rated Blitz game"]
[Site "https://lichess.org/BBBB2222"]
[Date "2026.10.02"]
[White "Rival2"]
[Black "Manoale62"]
[Result "1-0"]

1. d4 d5 2. c4 e6 1-0`;

const backup = (extra: object = {}) =>
  JSON.stringify({
    games: {
      'https://lichess.org/AAAA1111': {
        id: 'https://lichess.org/AAAA1111', pgn: PGN1, tags: ['Peças soltas', 'Minha etiqueta nova'], notes: 'Esqueci o mate.',
        ttt: { link: 'https://taketaketake.com/games/x', text: 'Resumo da partida\nVocê perdeu.' },
        pc: { '1': 'Abertura do rei.', '2': '' }, mk: { '3': '#FF765B' },
      },
      'https://lichess.org/BBBB2222': { id: 'https://lichess.org/BBBB2222', pgn: PGN2, tags: [], notes: '' },
    },
    tags: ['Peças soltas', 'Teoria de abertura'],
    tagDesc: { 'Peças soltas': 'Deixei uma peça solta.' },
    myNames: ['Manoale62', 'Alencar'],
    last: null,
    ...extra,
  });

const novoAmbiente = () => {
  const folder = mkdtempSync(join(tmpdir(), 'manoale-cl-'));
  return {
    biblioteca: new Library(join(folder, 'biblioteca.json')),
    annotations: new AnnotationStore(join(folder, 'anotacoes.json')),
    config: new ConfigFile(join(folder, 'config.json')),
    folder: folder,
  };
};

describe('lerBackupChessLog', () => {
  it('recusa arquivos que não são do ChessLog, com mensagem clara', () => {
    expect(mensagemEm(() => readChessLogBackup('isso não é json'))).toMatch(/JSON/);
    expect(mensagemEm(() => readChessLogBackup('{"foo":1}'))).toMatch(/ChessLog/);
    expect(mensagemEm(() => readChessLogBackup('{"foo":1}'), 'en')).toMatch(/ChessLog backup/);
  });
});

describe('anotações', () => {
  it('converte o formato do ChessLog (notes, ttt.text, pc, mk) e ignora o vazio', () => {
    const a = chessLogAnnotation({
      tags: ['A', 'A', ' B '], notes: 'oi', ttt: { link: 'l', text: 't' }, pc: { '1': 'x', '2': '' }, mk: { '3': '#fff' },
    })!;
    expect(a).toEqual({ tags: ['A', 'B'], notes: 'oi', ttt: { link: 'l', text: 't' }, comments: { '1': 'x' }, marks: { '3': '#fff' } });
    expect(chessLogAnnotation({ tags: [], notes: '' })).toBeUndefined();
  });

  it('mesclar une etiquetas e nunca apaga o texto que o usuário já escreveu no app', () => {
    const atual = normalizeAnnotation({ tags: ['A'], notes: 'minha nota' });
    const vindo = normalizeAnnotation({ tags: ['B'], notes: 'nota do ChessLog', ttt: { link: 'l', text: 't' } });
    expect(mergeAnnotation(atual, vindo)).toMatchObject({ tags: ['A', 'B'], notes: 'minha nota', ttt: { link: 'l', text: 't' } });
  });

  it('o armazém grava, reabre e remove a anotação que ficou vazia', () => {
    const { folder: pasta } = novoAmbiente();
    const arq = join(pasta, 'a.json');
    const a = new AnnotationStore(arq);
    expect(a.tags().map((e) => e.name)).toEqual(DEFAULT_TAGS.map((e) => e.name));
    a.save('x', { tags: ['Peças soltas'], notes: 'n' });
    expect(new AnnotationStore(arq).get('x')).toMatchObject({ tags: ['Peças soltas'], notes: 'n' });
    a.save('x', { tags: [], notes: '' });
    expect(new AnnotationStore(arq).get('x')).toBeUndefined();
  });
});

describe('importarChessLog', () => {
  it('traz partidas, etiquetas, notas, Take Take Take, comentários, marcas e os seus nomes', () => {
    const { biblioteca, annotations: anotacoes, config } = novoAmbiente();
    const r = importChessLog(backup(), biblioteca, anotacoes, config);
    expect(r).toMatchObject({ games: 2, added: 2, duplicates: 0, withTag: 1, withNotes: 1, withTakeTakeTake: 1, withComments: 1 });
    expect(r.failures).toEqual([]);
    expect(biblioteca.size).toBe(2);

    const id1 = readGame(PGN1).id;
    expect(anotacoes.get(id1)).toMatchObject({
      tags: ['Peças soltas', 'Minha etiqueta nova'],
      notes: 'Esqueci o mate.',
      ttt: { link: 'https://taketaketake.com/games/x' },
      comments: { '1': 'Abertura do rei.' },
      marks: { '3': '#FF765B' },
    });
    expect(anotacoes.get(readGame(PGN2).id)).toBeUndefined(); // nothing from the user
    expect(r.newTags).toContain('Minha etiqueta nova'); // label used, but outside the backup's list
    expect(anotacoes.tags().map((e) => e.name)).toContain('Minha etiqueta nova');
    expect(anotacoes.tags().find((e) => e.name === 'Peças soltas')?.description).toBe('Deixei uma peça desprotegida e me arrependi.'); // the app's wins
    expect(config.get().myNames).toEqual(['Manoale62', 'Alencar']);
    expect(r.addedNames).toEqual(['Manoale62', 'Alencar']);
  });

  it('importar o mesmo backup duas vezes não duplica nada', () => {
    const { biblioteca, annotations: anotacoes, config } = novoAmbiente();
    importChessLog(backup(), biblioteca, anotacoes, config);
    const segunda = importChessLog(backup(), biblioteca, anotacoes, config);
    expect(segunda).toMatchObject({ added: 0, duplicates: 2, addedNames: [] });
    expect(biblioteca.size).toBe(2);
    expect(anotacoes.get(readGame(PGN1).id)?.tags).toEqual(['Peças soltas', 'Minha etiqueta nova']);
  });

  it('não sobrescreve a nota que o usuário escreveu no app', () => {
    const { biblioteca, annotations: anotacoes, config } = novoAmbiente();
    importChessLog(backup(), biblioteca, anotacoes, config);
    const id1 = readGame(PGN1).id;
    anotacoes.save(id1, { notes: 'nota nova no Manoale Chess' });
    importChessLog(backup(), biblioteca, anotacoes, config);
    expect(anotacoes.get(id1)?.notes).toBe('nota nova no Manoale Chess');
  });

  it('uma partida ruim não derruba as outras', () => {
    const { biblioteca, annotations: anotacoes, config } = novoAmbiente();
    const ruim = backup({
      games: {
        a: { pgn: PGN1, tags: [], notes: '' },
        b: { pgn: '[White "A"]\n[Black "B"]\n\n1. e4 e4 *', tags: [], notes: '' },
        c: { pgn: '', tags: [], notes: '' },
      },
    });
    const r = importChessLog(ruim, biblioteca, anotacoes, config);
    expect(r.added).toBe(1);
    expect(r.failures).toHaveLength(2);
  });
});
