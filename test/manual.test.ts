import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error .mjs module without types
import { inline, mdToBody, mdToHtml } from '../scripts/md-to-html.mjs';

describe('md-to-html', () => {
  it('formata o texto em linha e protege o HTML', () => {
    expect(inline('**forte** e *suave* e `cp` <b>')).toBe('<strong>forte</strong> e <em>suave</em> e <code>cp</code> &lt;b&gt;');
  });

  it('títulos, listas, citações e linhas', () => {
    const html = mdToBody('# Título\n\nUm parágrafo\nem duas linhas.\n\n- um\n- dois\n  continua\n\n1. a\n2. b\n\n> citação **forte**\n\n---\n');
    expect(html).toContain('<h1>Título</h1>');
    expect(html).toContain('<p>Um parágrafo em duas linhas.</p>');
    expect(html).toContain('<ul><li>um</li><li>dois continua</li></ul>');
    expect(html).toContain('<ol><li>a</li><li>b</li></ol>');
    expect(html).toContain('<blockquote><p>citação <strong>forte</strong></p></blockquote>');
    expect(html).toContain('<hr>');
  });
});

describe('manual das descobertas', () => {
  const md = readFileSync('docs/discoveries-guide.pt-BR.md', 'utf8');
  const html = mdToHtml(md, 'Manual');

  it('vira uma página completa, com acentos e sem Markdown sobrando', () => {
    expect(html).toContain('<html lang="pt-BR">');
    expect(html).toContain('O BASE DO SEU JOGO');
    expect(html).toContain('<h2>1. A pergunta mais importante');
    expect(html).toContain('<h2>Antes de tudo: trazer as suas partidas</h2>');
    expect(html).toContain('<ol><li>Baixe as suas partidas em PGN'); // step by step without depending on ChessLog
    expect(html).not.toMatch(/\*\*[^*]/); // no bold was left unconverted
    expect(html).not.toMatch(/^#+ /m); // no heading was left unconverted
  });

  it('os números citados do exemplo batem com a análise real (conferidos à mão em 30/10/2026)', () => {
    // 93 of 207 losses by a single mistake (45%); 25/31/44 composition; 87 of 152 converted (57%); 29 mates
    for (const trecho of ['93 das 207 derrotas (45%)', '25% foram peça sem defesa', '57%', '29 mates deixados escapar']) {
      expect(md, trecho).toContain(trecho);
    }
  });
});

describe('o guia em inglês', () => {
  const en = readFileSync('docs/discoveries-guide.md', 'utf8');
  const pt = readFileSync('docs/discoveries-guide.pt-BR.md', 'utf8');
  const html = mdToHtml(en, 'Guide', 'en');

  it('vira uma página completa em inglês, sem Markdown sobrando', () => {
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('THE BASE OF YOUR GAME');
    expect(html).toContain('<h2>Before anything else: bring in your games</h2>');
    expect(html).not.toMatch(/\*\*[^*]/);
    expect(html).not.toMatch(/^#+ /m);
  });

  it('cita os mesmos números reais do exemplo que a versão em português', () => {
    for (const trecho of ['93 of the 207 losses (45%)', '25% were loose pieces', '57%', '29 missed mates']) {
      expect(en, trecho).toContain(trecho);
    }
  });

  it('tem os mesmos capítulos, na mesma ordem, e as mesmas notas importantes (não sobrou nada sem traduzir)', () => {
    const capitulos = (md: string) => [...md.matchAll(/^## (\d+)\./gm)].map((m) => m[1]);
    expect(capitulos(en)).toEqual(capitulos(pt));
    expect(capitulos(en)).toHaveLength(11);
    // the same numbers appear in both texts (percentages and counts of the example)
    const numeros = (md: string) => [...new Set(md.match(/\b\d+(?:[.,]\d+)?%/g) ?? [])].map((n) => n.replace(',', '.')).sort();
    expect(numeros(en)).toEqual(numeros(pt));
    // neither of them uses the old name anymore
    expect(en + pt).not.toMatch(/Manoale (Chess)?(?!62)/);
  });
});