# BlunderFind

*English: [README.md](README.md)*

Uma interface de xadrez que encontra o padrão por trás dos seus erros graves. Feito para quem quer entender os próprios erros.

> **Site:** [blunderfind.github.io/BlunderFind](https://blunderfind.github.io/BlunderFind/) · **Baixar:** [Windows e Linux](https://github.com/blunderfind/BlunderFind/releases/latest). Versão em pré-lançamento.

Importe as suas partidas em PGN, deixe o engine que você escolher analisá-las e veja onde você perde pontos: o ponto fraco que mais custa, mates deixados escapar, vantagens que não viraram vitória, o lance que decidiu cada partida e a sua evolução ao longo do tempo. Tudo roda no seu computador; as suas partidas não saem dele.

> **Situação:** pré-lançamento. Ainda não há instalador assinado (veja [Instalação](#instalação)).

## Recursos

**Encontre o padrão nas suas próprias partidas**

- **O BASE do seu jogo.** Olha todas as suas partidas de uma vez e aponta o ponto fraco que mais custa, por exemplo: *"584 das suas 1.350 derrotas (43%) foram decididas por um único erro grave numa posição que ainda estava igual ou melhor."*
- **A causa, em palavras.** Cada erro decisivo é classificado como *peça sem defesa*, *tática permitida*, *levou mate* ou *a posição piorou sem tática imediata*, com a porcentagem de cada uma.
- **Para onde olhar.** Nas derrotas por um lance, onde o golpe do adversário bateu (a peça que você tinha acabado de mover, outra peça ou o seu rei); nas chances que você deixou passar, o que o melhor lance fazia. Os dois dão nome às quatro táticas clássicas (garfo, cravada, espeto, ataque descoberto) quando está claro, e terminam com três perguntas para se fazer na partida.
- **Outros achados:** vantagens que não viraram vitória, mates deixados escapar, a sua fase mais fraca, o ritmo de jogo (quando há relógio), as aberturas que custam pontos e a sua evolução mês a mês.
- **O seu rating por site e ritmo**, lido das suas próprias partidas (sem estimativa).

**Do número ao lance**

- **Um `›` ao lado de cada número** abre as partidas que o formam, e cada uma abre direto no lance do problema. Um botão amarelo (ou Alt + ←, ou o botão voltar do mouse) leva de volta à mesma lista.
- **Setas de erro no tabuleiro:** verde é o melhor lance, amarela é o que você jogou, vermelha é o que o adversário podia fazer.
- **Perguntas sobre o lance** ("Foi erro mesmo?", "O que eu devia ter jogado?", "Por que não este lance?"), respondidas só com os números do engine e as regras do xadrez. A mesma posição dá sempre a mesma resposta.
- **Palavras no lugar de números de máquina** ("Você estava ganhando e ficou em posição igual") e um glossário "?" para os termos difíceis.

**Treine com o que você errou**

- **Jogar o melhor lance e continuar contra a engine**, a partir da posição do erro ou de qualquer posição.
- **Jogar contra engines** (Maia, Stockfish e outras) com relógio.
- **Tarefa de casa:** etiquete as suas derrotas (as nove etiquetas do ChessLog), com contador e botão "próxima derrota sem etiqueta". O programa sugere a etiqueta pela causa do erro. Também há notas por partida.
- **Um relatório para imprimir ou salvar em PDF**, com os momentos mais pesados de cada tipo de erro desenhados no tabuleiro.

**Prático**

- **Escolha o seu engine** (qualquer um que fale UCI). Várias partidas são analisadas ao mesmo tempo. Num notebook de 2020 com 8 threads (Intel i5-10210U), o Stockfish 19 em profundidade 14 com 3 linhas, 4 partidas por vez, levou cerca de 7 segundos por partida em média; o seu tempo depende do computador e dos ajustes.
- **Traga as suas partidas de vários lugares:** arquivos PGN, pastas, texto colado, backups do Lucas Chess e do ChessLog e os relógios do Lichess. Vêm 20 partidas de exemplo.
- **Leve tudo para outro computador** com um arquivo de backup (Windows e Linux). O perfil fica em cache, então abre rápido.
- **Fácil de ler:** coordenadas fora do tabuleiro, barras de rolagem sempre visíveis, zoom, três cores de tabuleiro e temas claro e escuro. Uma barra amarela entre o tabuleiro e o painel lateral muda só o tamanho do tabuleiro (o texto continua igual).
- Português, inglês e espanhol (o espanhol é um primeiro rascunho: correções são bem-vindas). A notação dos lances pode seguir a interface ou ser escolhida. Gratuito e de código aberto.

## O que é e o que não é

- **Local.** Sem conta, sem precisar de internet, sem telemetria. O programa nunca procura atualizações sozinho: só se você abrir **Sobre** e clicar em **Procurar atualização**, ele pergunta ao GitHub qual é o número da versão mais recente (nada sobre você é enviado, e nada é baixado nem instalado). A versão da Microsoft Store é atualizada pela loja.
- **Sem IA generativa.** As respostas do programa sobre um lance ("Foi erro mesmo?", "O que eu devia ter jogado?", "Por que não este lance?") são montadas com os números que o seu engine calculou e com as regras do xadrez. A mesma posição sempre recebe a mesma resposta. Não há chatbot nem texto escrito por modelo de linguagem.
- **Os engines que você conecta são seus.** Stockfish, Lc0, Maia e outros podem usar redes neurais por dentro. Eles rodam no seu computador e não fazem parte deste repositório.
- **Mostra um padrão, não uma causa.** O programa conta onde e quantas vezes. Por que acontece é você quem descobre. Ele não promete nada sobre o seu rating.

## Roteiro

O que existe hoje e o que está planejado. Não há datas firmes: é um projeto pessoal, e nada aqui é promessa.

| Área | Situação | Hoje |
|---|---|---|
| Erros táticos | Feito (básico) | Quatro causas do erro decisivo (peça sem defesa, tática permitida, mate, posição piorou), onde o golpe bateu, e quatro motivos com nome (garfo, cravada, espeto, ataque descoberto), só quando está claro. As regras foram conferidas nas partidas do próprio autor com o Stockfish, ainda não com os problemas do Lichess. Outros motivos e padrões de mate não entram. |
| Erros posicionais | Planejado | Só existe o genérico "a posição piorou sem tática imediata". Detectores por regras (estrutura de peões, colunas abertas, segurança do rei) estão planejados. |
| Conversão | Feito (básico) | Vantagens que não viraram vitória e mates deixados escapar. |
| Gestão de tempo | Feito (básico) | Como os seus lances e erros se dividem por tempo gasto, quando as partidas têm relógio. |
| Aberturas | Feito (básico) | Resultados por abertura e as aberturas que custam pontos. |
| Finais | Parcial | A sua fase mais fraca da partida, sem distinguir os tipos de final. |
| Cálculo | Ideia | Difícil de medir por regras; sem plano ainda. |
| Hábitos | Parcial | Erros graves jogados rápido, e partidas que você desistiu quando o engine não via a posição como perdida (com a pergunta "Era preciso desistir?"). Padrões como "erros depois de uma derrota" são uma ideia. |

Também planejado: um instalador assinado.

Os rótulos: *Feito (básico)* funciona hoje de forma simples; *Parcial* funciona para parte da área; *Planejado* é intenção; *Ideia* é só um pensamento.

## Como foi feito

O BlunderFind foi desenvolvido pelo autor com a ajuda de um assistente de programação com IA (Claude, da Anthropic). Por isso o histórico de commits lista o assistente como coautor. A mascote e os primeiros rascunhos das traduções também foram feitos com ajuda de IA. O programa em si não usa IA generativa quando está rodando.

## Instalação

Baixe o pacote portátil do seu sistema na [última versão](https://github.com/blunderfind/BlunderFind/releases/latest) ou pelo [site](https://blunderfind.github.io/BlunderFind/). A versão da Microsoft Store está planejada. [Política de privacidade](PRIVACY.md).

As versões de pré-lançamento saem com um arquivo `SHA256SUMS.txt`. Para conferir um download no Windows (PowerShell):

```
Get-FileHash .\BlunderFind-portable.zip -Algorithm SHA256
```

O resultado deve ser igual à linha desse arquivo em `SHA256SUMS.txt`. Como o programa ainda não tem assinatura de código, o Windows pode mostrar um aviso na primeira vez que você abrir.

No Linux (x86-64), baixe `BlunderFind-linux-x64.tar.gz`, confira com `sha256sum -c SHA256SUMS.txt --ignore-missing`, extraia e abra com `./blunderfind.sh` (ele roda com o sandbox do Chromium desligado, o que alguns sistemas exigem; o programa só abre arquivos locais).

Para rodar a partir do código (precisa de Node.js 22 ou mais novo):

```
npm install
npm start
```

## Agradecimentos

- A ideia nasceu de usar o **[Lucas Chess](https://lucaschess.pythonanywhere.com)**, de Lucas Monge, que gentilmente lista o BlunderFind na seção "Related projects" do site dele. Obrigado, Lucas! O BlunderFind lê PGNs do Lucas Chess e backups do ChessLog, e o resumo da partida segue as regras do relatório do Lucas Chess (perda média por lance, momentos críticos). É um projeto independente, escrito do zero, sem vínculo com o Lucas Chess.
- **Lichess**: o tabuleiro ([chessground](https://github.com/lichess-org/chessground)) e as exportações de partidas que muita gente usa como fonte.
- **Stockfish, Lc0, Maia, Patricia**: os engines com que o programa conversa pelo protocolo UCI.
- **chess.js** (regras do xadrez) e **Electron**.

As licenças estão em [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Licença

[GPL-3.0-or-later](LICENSE).
