/**
 * Converts the guide (simple Markdown) into a single HTML page, in the same look as the app (light/dark). It covers
 * only what the guide uses: headings, paragraphs, lists, quotes, rule, **bold**, *italic* and `code`.
 */

const escapar = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function inline(texto) {
  return escapar(texto)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}

export function mdToBody(md) {
  const linhas = md.replace(/^﻿/, '').split(/\r?\n/);
  const saida = [];
  let i = 0;
  const vazia = (l) => l.trim() === '';

  while (i < linhas.length) {
    const l = linhas[i];
    if (vazia(l)) {
      i++;
    } else if (/^---+\s*$/.test(l)) {
      saida.push('<hr>');
      i++;
    } else if (/^#{1,3}\s/.test(l)) {
      const nivel = /^#+/.exec(l)[0].length;
      saida.push(`<h${nivel}>${inline(l.replace(/^#+\s*/, ''))}</h${nivel}>`);
      i++;
    } else if (/^>/.test(l)) {
      const bloco = [];
      while (i < linhas.length && /^>/.test(linhas[i])) bloco.push(linhas[i++].replace(/^>\s?/, ''));
      saida.push(`<blockquote>${mdToBody(bloco.join('\n'))}</blockquote>`);
    } else if (/^(\s*)([-*]|\d+\.)\s/.test(l)) {
      const ordenada = /^\s*\d+\./.test(l);
      const itens = [];
      while (i < linhas.length && (/^(\s*)([-*]|\d+\.)\s/.test(linhas[i]) || (/^\s{2,}\S/.test(linhas[i]) && itens.length))) {
        if (/^(\s*)([-*]|\d+\.)\s/.test(linhas[i])) itens.push(linhas[i].replace(/^\s*([-*]|\d+\.)\s+/, ''));
        else itens[itens.length - 1] += ' ' + linhas[i].trim(); // continuation of the item
        i++;
      }
      const tag = ordenada ? 'ol' : 'ul';
      saida.push(`<${tag}>${itens.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`);
    } else {
      const par = [];
      while (i < linhas.length && !vazia(linhas[i]) && !/^(---+\s*$|#{1,3}\s|>|\s*([-*]|\d+\.)\s)/.test(linhas[i])) par.push(linhas[i++].trim());
      saida.push(`<p>${inline(par.join(' '))}</p>`);
    }
  }
  return saida.join('\n');
}

const CSS = `
:root{--fundo:#f2f1ec;--painel:#fff;--texto:#1d1d1b;--suave:#6b6a65;--linha:#dedcd4;--destaque:#2f6f4f;--selecao:#e3efe8}
@media (prefers-color-scheme:dark){:root{--fundo:#17181a;--painel:#202225;--texto:#e8e6e1;--suave:#9a9890;--linha:#2f3236;--destaque:#5fb286;--selecao:#26352d}}
*{box-sizing:border-box}
body{margin:0;background:var(--fundo);color:var(--texto);font:17px/1.65 system-ui,"Segoe UI",sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 20px 80px}
h1{font-size:34px;line-height:1.15;margin:0 0 6px}
h2{font-size:24px;margin:44px 0 10px;padding-top:6px}
h3{font-size:18px;margin:26px 0 6px;color:var(--destaque)}
p,li{margin:0 0 12px}
li{margin-bottom:6px}
ul,ol{padding-left:24px;margin:0 0 14px}
hr{border:0;border-top:1px solid var(--linha);margin:34px 0}
blockquote{margin:16px 0;padding:12px 18px;background:var(--selecao);border-left:6px solid var(--destaque);border-radius:0 10px 10px 0}
blockquote p:last-child{margin-bottom:0}
code{background:var(--painel);border:1px solid var(--linha);border-radius:5px;padding:1px 6px;font-size:.92em}
strong{font-weight:700}
`;

export function mdToHtml(md, titulo = 'Manual', lang = 'pt-BR') {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(titulo)}</title>
<style>${CSS}</style>
</head>
<body><main>
${mdToBody(md)}
</main></body>
</html>
`;
}
