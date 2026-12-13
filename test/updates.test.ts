import { describe, expect, it } from 'vitest';
import { isLinkKey, isNewer, LINKS, MAX_ANSWER, parseVersion, readLatest } from '../src/core/updates';

describe('parseVersion', () => {
  it('lê 1.0.1 e v1.0.1', () => {
    expect(parseVersion('1.0.1')).toEqual([1, 0, 1]);
    expect(parseVersion('v2.10.3')).toEqual([2, 10, 3]);
    expect(parseVersion(' v1.0.0 ')).toEqual([1, 0, 0]);
  });

  it.each(['', '1.0', '1.0.0.1', 'v1.0.x', '1.0.0-beta', 'latest', '<script>', '1.0.99999', '../../x', null, 5, {}])(
    'recusa %j',
    (entrada) => {
      expect(parseVersion(entrada)).toBeNull();
    },
  );
});

describe('isNewer', () => {
  it('compara parte por parte, não como texto', () => {
    expect(isNewer([1, 0, 1], [1, 0, 0])).toBe(true);
    expect(isNewer([1, 10, 0], [1, 9, 0])).toBe(true);
    expect(isNewer([2, 0, 0], [1, 99, 99])).toBe(true);
    expect(isNewer([1, 0, 0], [1, 0, 0])).toBe(false);
    expect(isNewer([1, 0, 0], [1, 0, 1])).toBe(false);
  });
});

describe('readLatest', () => {
  const resposta = (extra: object) => JSON.stringify({ tag_name: 'v1.0.1', ...extra });

  it('avisa quando há versão mais nova', () => {
    expect(readLatest(resposta({}), '1.0.0')).toEqual({ status: 'newer', latest: '1.0.1' });
  });

  it('diz que está em dia quando a versão é a mesma ou maior', () => {
    expect(readLatest(resposta({}), '1.0.1')).toEqual({ status: 'current', latest: '1.0.1' });
    expect(readLatest(resposta({}), '1.2.0')).toEqual({ status: 'current', latest: '1.0.1' });
  });

  it('ignora rascunhos e pré-lançamentos', () => {
    expect(readLatest(resposta({ draft: true }), '1.0.0')).toEqual({ status: 'error' });
    expect(readLatest(resposta({ prerelease: true }), '1.0.0')).toEqual({ status: 'error' });
  });

  it('qualquer coisa inesperada é erro, nunca ação', () => {
    expect(readLatest('not json', '1.0.0')).toEqual({ status: 'error' });
    expect(readLatest('null', '1.0.0')).toEqual({ status: 'error' });
    expect(readLatest('[]', '1.0.0')).toEqual({ status: 'error' });
    expect(readLatest(JSON.stringify({ tag_name: 'v9.9.9; rm -rf /' }), '1.0.0')).toEqual({ status: 'error' });
    expect(readLatest(JSON.stringify({ tag_name: 'v1.0.1', html_url: 'https://evil.example' }), '1.0.0').status).toBe('newer');
    expect(readLatest(resposta({}), 'abc')).toEqual({ status: 'error' });
    expect(readLatest('x'.repeat(MAX_ANSWER + 1), '1.0.0')).toEqual({ status: 'error' });
  });

  it('o resultado nunca carrega endereço vindo da resposta', () => {
    const r = readLatest(JSON.stringify({ tag_name: 'v1.0.1', html_url: 'https://evil.example' }), '1.0.0');
    expect(JSON.stringify(r)).not.toContain('evil');
  });
});

describe('links fixos', () => {
  it('só aceita as chaves conhecidas e todos os endereços são https do projeto', () => {
    expect(isLinkKey('releases')).toBe(true);
    expect(isLinkKey('site')).toBe(true);
    expect(isLinkKey('issues')).toBe(true);
    expect(isLinkKey('api')).toBe(false);
    expect(isLinkKey('https://evil.example')).toBe(false);
    for (const url of Object.values(LINKS)) {
      expect(url.startsWith('https://')).toBe(true);
      expect(/^https:\/\/(api\.github\.com\/repos\/blunderfind\/|github\.com\/blunderfind\/|blunderfind\.github\.io\/)/.test(url)).toBe(true);
    }
  });
});
