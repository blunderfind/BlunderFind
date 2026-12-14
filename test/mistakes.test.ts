import { describe, expect, it } from 'vitest';
import { classifyMistake, type MistakeType } from '../src/core/mistakes';
import { createTranslator, say } from '../src/core/i18n';

const en = createTranslator('en');
const pt = createTranslator('pt', undefined, 'en');
const emIngles = (t: MistakeType | undefined) => (t ? say(en, t.reason) : undefined);
const emPortugues = (t: MistakeType | undefined) => (t ? say(pt, t.reason) : undefined);

// after 1.e4 e5 2.Nf3 (Black to move)
const APOS_2NF3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
// after 1.e4 (Black to move)
const APOS_1E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('classificarErro: o que o jogador não viu', () => {
  it('peça sem defesa: a resposta captura e não dá para recapturar', () => {
    const t = classifyMistake({ fenBefore: APOS_2NF3, played: 'd8h4', answer: 'f3h4', number: 2 });
    expect(t).toMatchObject({ key: 'loose_piece', tag: 'Peças soltas' });
    expect(emIngles(t)).toBe('the queen on h4 was left undefended and was captured');
    expect(emPortugues(t)).toBe('a dama em h4 ficou sem defesa e foi capturada');
  });

  it('em português a frase concorda com o gênero da peça (a torre, o bispo)', () => {
    // the white rook on a1 is left undefended after any move and is captured by the black queen
    const torre = classifyMistake({ fenBefore: '4k3/8/8/8/8/8/q7/R3K3 w - - 0 1', played: 'e1d1', answer: 'a2a1', number: 20 });
    expect(emPortugues(torre)).toBe('a torre em a1 ficou sem defesa e foi capturada');
    expect(emIngles(torre)).toBe('the rook on a1 was left undefended and was captured');
    const bispo = classifyMistake({ fenBefore: '4k3/8/8/8/8/8/q7/B3K3 w - - 0 1', played: 'e1d1', answer: 'a2a1', number: 20 });
    expect(emPortugues(bispo)).toBe('o bispo em a1 ficou sem defesa e foi capturado');
    expect(emIngles(bispo)).toBe('the bishop on a1 was left undefended and was captured');
  });

  it('captura que dá para recapturar é tática permitida (troca ruim), não peça solta', () => {
    const antes = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const t = classifyMistake({ fenBefore: antes, played: 'c6d4', answer: 'f3d4', number: 3 });
    expect(t).toMatchObject({ key: 'tactic', tag: 'Tática permitida' });
    expect(emIngles(t)).toContain('knight on d4');
    expect(emPortugues(t)).toContain('cavalo em d4');
  });

  it('xeque na resposta é tática permitida', () => {
    const t = classifyMistake({ fenBefore: APOS_1E4, played: 'f7f6', answer: 'd1h5', number: 1 });
    expect(t).toMatchObject({ key: 'tactic', tag: 'Tática permitida' });
    expect(emIngles(t)).toContain('Qh5+');
    expect(emPortugues(t)).toContain('Qh5+');
  });

  it('mate contra vence tudo: é segurança do rei', () => {
    const t = classifyMistake({ fenBefore: APOS_2NF3, played: 'g8f6', answer: 'f3e5', number: 2, mateAgainst: 2 });
    expect(t).toMatchObject({ key: 'mate', tag: 'Segurança do rei' });
    expect(emIngles(t)).toContain('mate in 2');
    expect(emPortugues(t)).toContain('mate em 2');
  });

  it('sem tática imediata, a etiqueta vem da fase da partida', () => {
    const quieto = { fenBefore: APOS_2NF3, played: 'a7a6', answer: 'b1c3' };
    expect(classifyMistake({ ...quieto, number: 5 })?.tag).toBe('Teoria de abertura');
    expect(classifyMistake({ ...quieto, number: 18 })?.tag).toBe('Estratégia de meio-jogo');
    expect(classifyMistake({ ...quieto, number: 40 })?.tag).toBe('Estratégia para o final do jogo');
    expect(classifyMistake({ ...quieto, number: 18 })?.key).toBe('positional');
  });

  it('o motivo é um texto estruturado (serializa em JSON e só vira frase na tela)', () => {
    const t = classifyMistake({ fenBefore: APOS_2NF3, played: 'd8h4', answer: 'f3h4', number: 2 });
    expect(JSON.parse(JSON.stringify(t?.reason))).toEqual({ id: 'error.loose_piece', params: { piece: 'q', square: 'h4' } });
  });

  it('entrada inválida não quebra', () => {
    expect(classifyMistake({ fenBefore: APOS_2NF3, played: 'e2e4', number: 2 })).toBeUndefined(); // illegal move in this position
    expect(classifyMistake({ fenBefore: APOS_2NF3, played: 'a7a6', answer: 'zz99', number: 2 })?.key).toBe('positional');
  });
});
