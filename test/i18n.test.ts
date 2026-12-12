import { describe, expect, it } from 'vitest';
import { createTranslator, DICTIONARIES, systemLanguage, LANGUAGES, resolveLanguage, type TextKey } from '../src/core/i18n';
import { en } from '../src/core/textos/en';
import { pt } from '../src/core/textos/pt';
import { normalize } from '../src/core/config';
import { BASE_TAGS } from '../src/core/defaultTags';

const k = (s: string) => s as TextKey;

describe('idioma do sistema', () => {
  it('pt-BR e pt-PT viram português; o resto cai no inglês', () => {
    expect(systemLanguage('pt-BR')).toBe('pt');
    expect(systemLanguage('pt_PT')).toBe('pt');
    expect(systemLanguage('en-US')).toBe('en');
    expect(systemLanguage('ja-JP')).toBe('en'); // still without a translation
    expect(systemLanguage(undefined)).toBe('en');
  });

  it('a escolha explícita vence o sistema; "auto" segue o sistema', () => {
    expect(resolveLanguage('en', 'pt-BR')).toBe('en');
    expect(resolveLanguage('pt', 'en-US')).toBe('pt');
    expect(resolveLanguage('auto', 'pt-BR')).toBe('pt');
    expect(resolveLanguage(undefined, 'en-GB')).toBe('en');
  });
});

describe('tradutor', () => {
  const dic = {
    en: { saudacao: 'Hello, {name}!', jogos_one: '{count} game', jogos_other: '{count} games', so_en: 'only English' },
    pt: { saudacao: 'Olá, {name}!', jogos_one: '{count} partida', jogos_other: '{count} partidas' },
  };

  it('troca os parâmetros', () => {
    expect(createTranslator('en', dic)(k('saudacao'), { name: 'Ana' })).toBe('Hello, Ana!');
    expect(createTranslator('pt', dic)(k('saudacao'), { name: 'Ana' })).toBe('Olá, Ana!');
  });

  it('escolhe singular e plural pelo parâmetro count', () => {
    const en = createTranslator('en', dic);
    expect(en(k('jogos'), { count: 1 })).toBe('1 game');
    expect(en(k('jogos'), { count: 2 })).toBe('2 games');
    expect(createTranslator('pt', dic)(k('jogos'), { count: 1 })).toBe('1 partida');
    expect(createTranslator('pt', dic)(k('jogos'), { count: 0 })).toBe('0 partidas');
  });

  it('o que falta numa língua cai no inglês; chave desconhecida aparece como está', () => {
    expect(createTranslator('pt', dic)(k('so_en'))).toBe('only English');
    expect(createTranslator('en', dic)(k('nao_existe'))).toBe('nao_existe');
  });

  it('parâmetro que falta fica visível em vez de virar "undefined"', () => {
    expect(createTranslator('en', dic)(k('saudacao'))).toBe('Hello, {name}!');
  });
});

describe('os dicionários do programa', () => {
  it('todo idioma tem todas as chaves do inglês', () => {
    const chavesEn = Object.keys(en).sort();
    for (const idioma of LANGUAGES) {
      expect(Object.keys(DICTIONARIES[idioma] ?? {}).sort(), idioma).toEqual(chavesEn);
    }
    expect(Object.keys(pt).sort()).toEqual(chavesEn);
  });

  it('nenhuma mensagem em texto simples está vazia', () => {
    for (const [nome, dic] of Object.entries(DICTIONARIES)) {
      for (const [chave, m] of Object.entries(dic ?? {})) {
        if (typeof m === 'string') expect(m.trim(), `${nome}:${chave}`).not.toBe('');
      }
    }
  });
});

describe('configuração', () => {
  it('idioma: padrão "auto"; aceita en/pt; valor inválido volta a "auto"', () => {
    expect(normalize({}).language).toBe('auto');
    expect(normalize({ language: 'pt' }).language).toBe('pt');
    expect(normalize({ language: 'en' }).language).toBe('en');
    expect(normalize({ language: 'xx' as never }).language).toBe('auto');
  });
});

describe('etiquetas padrão', () => {
  it('cada uma tem nome e descrição nos dois idiomas; em português são exatamente o que está gravado', () => {
    const en = createTranslator('en');
    const pt = createTranslator('pt');
    expect(BASE_TAGS).toHaveLength(9);
    for (const e of BASE_TAGS) {
      expect(pt(`tag.${e.key}` as TextKey), e.key).toBe(e.name);
      expect(pt(`tag.${e.key}.desc` as TextKey), e.key).toBe(e.description);
      expect(en(`tag.${e.key}` as TextKey), e.key).not.toBe(`tag.${e.key}`);
      expect(en(`tag.${e.key}.desc` as TextKey), e.key).not.toBe(`tag.${e.key}.desc`);
    }
  });
});