# Manual das descobertas

**O que o BlunderFind pode te mostrar sobre o seu próprio jogo**

*Feito para quem quer entender os próprios erros.*

Este não é um manual de botões. Os botões você descobre sozinho em cinco minutos. Este manual é sobre outra coisa:
**o que as suas partidas estão tentando te dizer**, e que quase nunca dá para enxergar olhando uma partida de cada vez.

Quem joga até uns 1800 de rating costuma ter *um* ponto fraco que se repete em dezenas de partidas, e quase sempre não
é o que a pessoa imagina. Estudar abertura, resolver problemas táticos e rever lances errados são esforços reais, mas só
valem a pena se apontarem para o problema certo. O BlunderFind serve para descobrir qual é.

> **Exemplo real.** Os números deste manual vêm das 307 partidas de blitz e rápidas do criador do programa, um jogador
> de nível iniciante-intermediário. Quando aparecer "no exemplo", é isso. As suas serão diferentes, e é justamente por
> isso que vale a pena olhar as suas.

---

## Antes de tudo: trazer as suas partidas

Você **não precisa de nenhum outro programa**. O BlunderFind lê arquivos PGN (o formato padrão de partidas de
xadrez), e tudo fica guardado no seu computador: nada é enviado pela internet.

1. Baixe as suas partidas em PGN do site onde você joga. No Lichess, pela página do seu perfil, na opção de baixar as
   partidas; marque o **relógio** e a **análise do computador** se essas opções aparecerem. No Chess.com, pelo arquivo
   de partidas. (As telas dos sites mudam de vez em quando.)
2. No BlunderFind, abra **Partidas** e use **Importar PGN…** (ou **Pasta…**, se tiver vários arquivos).
   Se o arquivo for grande, uma tela deixa você escolher o que entra (ritmos, período, mínimo de lances) e mostra, antes
   de importar, quantas partidas entram e quanto tempo levaria para analisá-las. Partidas que você já tem nunca são
   refeitas.
3. Em **Ajustes**, escreva o seu nome de jogador **do jeito que aparece no site**. É assim que o programa sabe quais
   lances são seus.
4. Abra **Gráficos**.

Três observações importantes:

- O Lichess só coloca as avaliações no PGN nas partidas em que a **análise do computador** foi pedida. Sem ela, o
  programa mostra resultados, aberturas e evolução, mas **não os erros**. A saída é clicar em **Analisar** (uma
  partida, ou várias de uma vez) e deixar o engine que você escolheu em **Engines** fazer o trabalho. Leva cerca de um
  minuto por partida, em segundo plano. A próxima seção explica como escolher quanto analisar.
- Se você já usava o **ChessLog** ou o **Lucas Chess**, não perde nada: em **Ajustes → Importar backup do ChessLog** o
  programa traz as partidas, as etiquetas, as anotações e os resumos do Take Take Take. Isso é só uma ajuda para quem já
  tinha esse material; não é obrigatório.
- Vai trocar de computador (Windows ou Linux)? Em **Ajustes → Mudar de computador**, salve um arquivo de backup e restaure no
  computador novo. As suas partidas, anotações, etiquetas, análises e ajustes vão junto. Só as engines não: no computador
  novo basta escolher a pasta delas.

---

## Escolher o que importar e analisar

Esta é a parte que mais gera dúvida no começo, então vale ler com calma. Quatro ideias resolvem tudo: **importar não é
analisar**; existem **dois tipos de avaliação**; **você** decide quanto analisar; e tudo pode ser feito **em etapas**,
sem refazer nada.

### Importar não é analisar

Importar só traz as partidas para dentro do programa. Leva segundos e quase não usa o processador. A **análise** (um
engine examinando cada lance) é outra etapa, bem mais lenta, e você escolhe quando e quanto fazer.

### A tela "Escolha o que importar"

Quando o arquivo tem mais de 30 partidas, aparece uma tela **antes** de importar. Nada entra até você clicar em
**Importar**. Nela você escolhe:

- **Ritmo.** Cada ritmo que existe no seu arquivo, com quantas partidas ele tem. Lê-se assim: **3+0** é 3 minutos sem
  acréscimo; **5+3** é 5 minutos com 3 segundos a mais por lance. Os ritmos de **menos de 5 minutos começam
  desmarcados**: no jogo muito rápido os erros costumam ser de pressa, e isso não ensina o básico. Se quiser, marque.
- **Mínimo de lances por jogador.** Ignora partidas muito curtas (uma desconexão, um abandono logo no começo), que só
  atrapalham as estatísticas. Começa em 15 e pode ser mudado em **Ajustes**.
- **De / Até.** O período, mês a mês.

Embaixo, o programa mostra quantas partidas **vão entrar**, quantas já estavam na sua biblioteca (essas **nunca são
refeitas**), quantas ficaram de fora e **quanto tempo levaria para analisar todas as que entram**. Os números mudam a cada
clique, então dá para ajustar até ficar do jeito que você quer. Arquivos pequenos entram direto, sem essa tela.

### Dois tipos de avaliação

- **Avaliação do PGN.** Vem dentro do arquivo, quando o site (ou outro programa) já analisou a partida. Com ela, os
  gráficos e o resumo já funcionam: o programa enxerga os erros.
- **Análise do seu engine.** É feita pelo BlunderFind, no seu computador, com o engine que você escolheu em **Engines**.
  Acrescenta o **melhor lance** (a seta verde), o **top 3** e o "o melhor era…".

Uma partida **sem nenhuma avaliação** (comum no Lichess quando a análise do computador não foi pedida) precisa da
análise do seu engine para mostrar os erros.

### Como pedir a análise

- **Uma partida:** o botão **Analisar** na própria partida.
- **As mais recentes:** em **Ajustes → Analisar as partidas mais recentes**, escolha quantas (200 é um bom começo). O
  programa pega as mais novas que ainda não foram analisadas e, na vez seguinte, as próximas, **sem repetir**. Deixe a
  caixa "só as minhas derrotas" **desmarcada**: analisar só derrotas distorce a taxa de conversão e a precisão (o
  programa avisa). A caixa **"pular as que já têm avaliação do PGN"** gasta o tempo só nas partidas que ainda não têm
  nada, o que aumenta a sua amostra mais depressa.
- **Todas as que não têm avaliação:** o botão na lateral de **Partidas**. Cuidado: é tudo de uma vez e pode levar horas.

### Aprofundar

O botão **Aprofundar com o meu engine** aparece quando há partidas que têm avaliação do PGN mas ainda não passaram pelo
seu engine. É **opcional**: os gráficos já funcionam sem isso. Aprofundar acrescenta o melhor lance, o top 3 e as setas
verdes. Ao clicar, abre a mesma tela de escolhas da importação, e você decide **quais** partidas aprofundar (por ritmo,
período e mínimo de lances) antes de confirmar. A ordem que mais rende: primeiro analise as partidas **sem nenhuma
avaliação**, que aumentam a amostra; aprofunde por último.

### Acompanhando o andamento

Enquanto a análise roda, uma faixa fica no **topo da janela, em qualquer tela**, com a barra de progresso geral
("partida 12 de 200") e o tempo que falta. Esse tempo é uma **estimativa**: ele oscila se o computador estiver ocupado
com outra coisa. Você pode continuar usando o programa, ou **cancelar** quando quiser: o que já terminou fica salvo. Num
computador simples, cada partida leva de 40 segundos a 1 minuto. Se o seu computador tem vários núcleos, o programa analisa **mais de uma partida ao mesmo tempo**, o que rende mais do que dar todas as threads a uma só: em **Ajustes → Análise das partidas** você escolhe quantas (0 deixa o programa decidir). O total de threads usado continua o mesmo, então o computador não esquenta mais; ainda assim, em notebook, vale olhar a temperatura numa análise longa.

### Quanto é suficiente?

Algumas centenas de partidas analisadas já mostram o seu padrão. Analise em **rodadas** (por exemplo, de 200 em 200) e
compare os **Gráficos** entre elas: se os achados quase não mudam, analisar mais só confirma o que você já viu.

### Usar um segundo computador para analisar

Para uma análise longa, dá para usar outro computador (ou deixá-lo trabalhando de madrugada):

1. Em **Ajustes → Mudar de computador**, salve o backup.
2. No outro computador, restaure esse arquivo e escolha o engine de lá.
3. Peça a análise lá.
4. Salve o backup de lá e restaure aqui.

O backup leva as partidas, as análises, as anotações, as etiquetas, os relógios e os ajustes. Ao restaurar, **nada é
apagado**: as partidas e as análises que você já tem ficam como estão, e só as novas entram. Os ajustes do arquivo
substituem os do computador de destino (os nomes de jogador são somados), e a escolha do engine não viaja.

### Partidas de exemplo

Ainda não tem partidas suas, ou quer só ver como o programa funciona? Em **Ajustes → Partidas de exemplo**, o botão
**Adicionar as partidas de exemplo** traz umas 20 partidas reais, **já analisadas**: um erro só que decidiu a partida,
um mate perdido, uma vantagem que não virou vitória e algumas vitórias limpas. Os nomes dos adversários ficam
escondidos. Elas aparecem em **Partidas** com a marca **exemplo** e **nunca entram nos seus gráficos nem na fila de
análise**, então não misturam com os seus números. Abra uma e use as setas do teclado para ver a seta vermelha (o que o
adversário ameaçava), a verde (o melhor lance) e o resumo da partida.

---

## 1. A pergunta mais importante: "o que realmente me faz perder?"

Abra a aba **Gráficos**. O primeiro que você vê é um banner grande com o título **"O BASE DO SEU JOGO"**.

O BASE é o ponto fraco que **afetou mais partidas suas**. O programa compara cinco candidatos e fica com o maior:

1. **Você perde partidas por um erro só**: derrotas decididas por um único lance ruim, numa posição que ainda estava boa.
2. **Você chega a vantagens e não converte**: partidas em que você chegou a +3 (três peões a mais, em avaliação) e não ganhou.
3. **Você deixa mates escaparem**: havia mate forçado e você jogou outro lance.
4. **Você erra mais quando joga rápido**: os erros graves se concentram nos lances jogados em poucos segundos.
5. **Uma abertura está te custando partidas**.

Existe um sexto achado, a **fase mais fraca** (abertura, meio-jogo ou final), mas ele nunca vira o BASE: diz *onde* as
coisas dão errado, não *por quê*. Isso importa, e voltamos a ele no capítulo 4.

> **No exemplo:** o BASE foi *"Você perde partidas por um erro só"*. **93 das 207 derrotas (45%)** foram decididas por um
> único erro grave numa posição que ainda estava igual ou melhor.

**O que você descobre aqui:** que o seu problema talvez não seja "jogar mal" no geral. Quase metade das derrotas do
exemplo vinha de *uma* distração numa partida que, até aquele momento, estava boa. Um problema assim se treina de um
jeito totalmente diferente de "não sei jogar finais".

Clique em **Ver as N partidas**: a lista mostra exatamente as partidas que formam o BASE, e **Abrir** leva você ao lance
do erro.

---

## 2. "Eu perco por um lance só?" O que o programa chama de visão afunilada

Muita gente descreve assim: *"eu olho fixo na minha jogada e não vejo o resto do tabuleiro"*. É como o jogador de futebol
que não levanta a cabeça para ver o colega livre: o xadrez também é um jogo de **equipe de peças**, e quem só enxerga a
própria ideia deixa de ver o que o adversário acabou de fazer.

O programa não lê a sua mente, mas mede se os números combinam com essa descrição, e **descobre que tipo de erro foi**,
olhando a resposta do adversário:

- **Peça sem defesa**: o adversário capturou uma peça que você deixou sem proteção.
- **Tática permitida**: ele ganhou material com uma captura ou um xeque que você não previu.
- **Mate sofrido**: depois do seu lance, ele passou a ter mate forçado.
- **Piora sem tática imediata**: a posição foi piorando sem um golpe isolado. Nesse caso o programa diz em qual fase.

São os nomes das etiquetas do ChessLog. A diferença é que **você não precisa digitar nada**: o programa sugere a
etiqueta (aba **Notas** da partida) e você só confirma.

> **No exemplo, dos 93 erros únicos:** 25% foram peça sem defesa, 31% foram tática permitida e 44% foram piora sem
> tática imediata. Em um quarto dos casos o jogador simplesmente largou uma peça. Isso se corrige com um hábito
> (olhar o que está sem proteção antes de mover), e não com estudo de teoria.
>
> (A fatia "piora sem tática imediata" é a maior, mas é a menos precisa: quando a análise vem só do PGN, o programa só
> enxerga a resposta que o adversário *realmente* jogou, e ele nem sempre pune o erro na hora. Com a análise do próprio
> BlunderFind, ele usa a melhor resposta do engine, e essa fatia costuma encolher.)

### As setas: ver o que você não viu

Abra uma partida e vá até o lance do erro. O tabuleiro mostra:

- **Antes do erro:** seta **verde** = o melhor lance; seta **amarela** = o que você jogou.
- **Depois do erro:** seta **vermelha** = o que o adversário podia fazer (a melhor resposta do engine; nas partidas sem
  análise do app, a resposta que ele realmente jogou).

Use as setas ← → para ir e voltar entre as duas posições. Faça isso com calma nos seus cinco piores erros. A ideia é
o hábito de **levantar a cabeça** antes de mover: em cada posição, perguntar *"o que mudou? o que o adversário ameaça?
o que está sem defesa?"*.

### Perguntas sobre o lance

Nos erros graves de partidas analisadas, abaixo do comentário aparece o bloco **Perguntas sobre este lance**. Clique
numa pergunta e a resposta abre embaixo:

- **Foi erro mesmo? Quanto custou?** Diz como você estava antes e como ficou depois ("antes você estava melhor; depois,
  perdendo"), ou que havia um mate forçado e ele escapou.
- **O que eu devia ter jogado?** O melhor lance do engine, como ficaria a posição com ele e as outras boas opções.
- **Por que não este lance?** A causa: uma peça que ficou sem defesa, uma tática do adversário, um mate ou uma piora
  sem tática imediata.
- **Por que o lance do engine era melhor?** O que ele faz (capturar, dar xeque) e a comparação entre os dois lances.
- **O que o adversário pode fazer agora?** A melhor resposta dele ao seu lance e o que ela causa.

Não é um chatbot nem texto gerado por modelo de linguagem, e nada é inventado: cada resposta sai do que o engine calculou e das regras do xadrez, e a
mesma posição dá sempre a mesma resposta. Por isso funciona em qualquer computador, sem internet. O que o programa **não**
responde é "qual é o plano nesta posição?": isso é estudo, e nenhum número do engine substitui.

---

## 3. "Eu converto o que ganho?"

Esse é o achado mais frustrante, e o mais comum em jogadores abaixo de 1800: chegar a uma posição ganha e **não ganhar**.

O programa conta as partidas em que você chegou a **+3 ou mais** e não venceu, e quantas dessas vezes havia um **mate
forçado** que você deixou passar.

> **No exemplo:** em 152 partidas o jogador chegou a +3; só 57% viraram vitória. E foram **29 mates deixados escapar**.

**O que você descobre:** se você é bom em *chegar* à vantagem mas ruim em *terminá-la*, o seu treino não é "jogar
melhor", é **converter**. E converter se treina de um jeito específico:

1. No Gráficos, abra "Ver as N partidas" do achado de vantagem.
2. Em uma partida, vá ao lance de **maior vantagem**.
3. Clique em **"Continuar daqui contra a engine"** e jogue a posição até o fim.

Sem puzzle e sem decorar nada: você treina o que *realmente* te custou pontos, com as suas posições.

---

## 4. "Onde na partida eu perco pontos?"

O gráfico **Perda média por fase** mostra quanto cada lance seu piora a posição, em *centésimos de peão* (cp), nos lances
1–10, 11–20, 21–30 e 31+. Quanto **menor**, melhor.

Cuidado ao interpretar. Dizer *"meu meio-jogo é fraco"* parece uma descoberta, mas é só uma **localização**: quase todo
mundo perde mais pontos no meio-jogo, simplesmente porque lá há mais coisas acontecendo. A pergunta útil é *"o que
acontece no meio-jogo?"*, e quem responde é o tipo de erro (capítulo 2).

> **No exemplo:** perda de 51, 85, 85 e 64 cp nas quatro fases (média de 69). O meio-jogo pesa mais, mas a diferença é
> moderada. O BASE estava em outro lugar.

---

## 4b. "Eu desisto cedo demais?"

O Lichess grava uma desistência como "Normal", igual ao mate, então a ficha da partida não distingue as duas. O
BlunderFind distingue: uma derrota que não terminou em mate nem por tempo é tratada como desistência. Quando você
desistiu **numa posição que o engine não via como perdida**, a partida entra no cartão **"Você desiste de posições que o
engine não via perdidas"**, com a contagem (e só ela: o programa não sabe **por que** você desistiu).

Clique no "›" do cartão e abra uma das partidas: ela abre no **último lance**. Ali aparece a pergunta **"Era preciso
desistir?"**, respondida só com o que o engine calculou: o lance que ele ainda via e como ficava a posição, em palavras. A
seta verde mostra esse lance. Se a posição estava mesmo perdida, o programa diz que desistir era razoável. E o botão
"Continuar daqui contra a engine" permite jogar a posição até o fim, que é um bom treino de resistência.

## 5. "Eu jogo rápido demais?"

Quando o PGN traz o relógio de cada lance (o Lichess costuma trazer; as partidas que você joga no BlunderFind sempre gravam), o
programa mede o **tempo gasto em cada lance** e responde: *os seus erros graves se concentram nos lances jogados em
menos de 4 segundos?*

Em **Gráficos**, o quadro **"O quanto você joga rápido"** mostra isso sempre que há relógio: como os seus lances e os seus
erros graves se dividem por tempo gasto (menos de 2 s, 2 a 4 s, 4 a 10 s…), contando do lance 11 em diante, porque a
abertura sai rápida por natureza. Se os erros graves **não** se concentram nos lances rápidos, isso também é uma
descoberta: a pressa não é o seu problema, e o treino deve ir para outro lugar.

**Já importou as suas partidas sem o relógio?** Não precisa refazer nada. Exporte de novo do Lichess, desta vez com
**relógios** marcado, e em **Ajustes → Dados complementares → Acrescentar os tempos de um arquivo do Lichess…** escolha
esse arquivo. O programa só acrescenta os tempos às partidas que você já tem: as partidas, as análises e as suas
anotações não são tocadas, e nada é reanalisado.

Só vira achado se isso se destacar de verdade (pelo menos 1,3 vez mais do que o esperado e uma amostra mínima), para não
inventar problema onde não existe.

> **No exemplo,** esse teste não pôde ser feito: o backup usado não guardava o relógio. Se você importar partidas
> sem relógio, o programa simplesmente não afirma nada sobre ritmo.

---

## 6. "Minhas aberturas funcionam?"

A tabela de **aberturas** mostra, para cada abertura e cor, quantas partidas, vitórias, empates e derrotas. Só entram
aberturas com **3 ou mais** partidas, e só viram achado as com **8 ou mais partidas e pelo menos 5 derrotas**, para uma
abertura não ser condenada por duas derrotas de azar.

Duas descobertas comuns: *"a abertura que eu mais gosto é a que mais me faz perder"* e *"jogo bem 3 aberturas, mas
perco todas as partidas da quarta"*.

Lembre: abertura quase nunca é o BASE de quem joga até 1800. Antes de estudar teoria, confira o achado principal.

---

## 7. "Estou melhorando?"

O gráfico **Evolução mês a mês** mostra o aproveitamento (vitória = 1, empate = ½). Ele só desenha meses com 3 ou mais
partidas e precisa de pelo menos 2 meses.

Para saber se você *de verdade* melhorou, não olhe um mês: **compare blocos de partidas**. Sugestão:

- Anote hoje: perda média por lance, % de derrotas por erro único, % de vantagens convertidas.
- Jogue 100 partidas com a mesma cadência de tempo (não misture blitz com rápida).
- Importe de novo e compare os três números, **não só o rating**. O rating oscila por motivos que não têm a ver
  com a sua evolução (quem você encontrou, o horário, o dia).

Se o BASE mudou de lugar, é um ótimo sinal: significa que o problema antigo deixou de ser o maior.

---

## 8. Treinar sem puzzle

Muita gente odeia problemas táticos genéricos (o autor também). O BlunderFind propõe treinar com **as suas próprias partidas**:

- **Setas do erro:** reveja os seus 5 piores erros, uma vez por semana (capítulo 2).
- **Jogar o melhor lance e continuar:** na partida, no lance do erro, o botão *"Jogar [lance] (o melhor) e continuar
  contra a engine"* volta à posição antes do erro, joga o que devia ter sido jogado e a engine responde dali. Você
  descobre se *sabe* continuar a partir da posição certa.
- **Converter vantagens:** capítulo 3.
- **Maia como espelho:** a Maia é uma engine que imita jogadores humanos de cada nível (de 1100 a 2200). Ela joga com
  calma e sem pressa. Se você segura uma Maia do seu nível, mas perde para humanos do mesmo nível, vale suspeitar de
  **pressa ou distração** (e conferir o capítulo 5), mais do que de falta de conhecimento. É uma pista, não uma prova.
- **Treino sem dicas** (padrão): ao clicar numa peça, o programa não mostra as casas possíveis. Você procura o lance.
  (Dá para ligar em Ajustes.)

---

## 9. O que os números não dizem

Honestidade vale mais do que um relatório bonito:

- **Mostrar não é provar a causa.** O programa mede *onde* e *quantas vezes*. *Por que* você faz isso (pressa, ansiedade,
  falta de hábito) é uma hipótese sua, e os números só dizem se ela é compatível.
- **Amostra pequena engana.** Com 10 partidas o diagnóstico é frágil; por isso ele só aparece a partir de 10, e fica
  mais firme com 50 ou mais.
- **Avaliações vêm de motores diferentes.** Nas partidas do Lichess, os números usam a avaliação que veio no PGN. Quando
  você analisa com o engine do BlunderFind, o resumo fica completo (inclui o melhor lance e o top-3) e pode divergir um
  pouco. Compare partidas do mesmo tipo entre si.
- **Não substitui um treinador.** Um bom treinador vê *como* você pensa e te explica o *porquê*. O programa faz a
  parte que um treinador não consegue fazer de graça: somar centenas de partidas e apontar o padrão. Os dois se
  complementam.

---

### O relatório para imprimir

Na página **Gráficos**, o botão **Relatório** (com a impressora) monta uma página só com o que importa: o seu rating, o
ponto fraco principal e os outros achados, em palavras, e, de cada tipo de erro, os **três momentos mais pesados**
desenhados no tabuleiro: a **seta verde** mostra o lance que o engine preferia e a **amarela**, o que você jogou. É o
"aqui poderia ter sido diferente". Dali você pode **imprimir** ou **salvar em PDF**. O relatório usa as partidas que
estiverem nos filtros da tela e, nos exemplos, só partidas já analisadas pelo próprio programa. Tudo é montado no seu
computador.

Ao lado de cada número que conta partidas há um **›**: clique nele para ver as partidas que formam o número e abrir cada
uma direto no lance do problema. Para voltar à mesma lista, use o botão **‹ Voltar à lista**, no alto da tela
Partidas (ou **Alt + ←**, ou o botão "voltar" do mouse).

## 10. Um roteiro de quatro semanas

**Semana 1: descobrir.** Importe as suas partidas, escreva o seu nome em Ajustes e abra Gráficos. Anote o BASE e os
três números do capítulo 7. Não treine ainda.

**Semana 2: enxergar.** Reveja os 5 piores erros do BASE com as setas. Veja qual tipo de erro se repete.

**Semana 3: treinar o hábito.** Escolha *uma* pergunta para fazer antes de cada lance (por exemplo, *"o que está sem
defesa?"*). Jogue 20 partidas só com esse foco. Treine a conversão (capítulo 3) em 3 posições.

**Semana 4: medir.** Importe as novas partidas e compare os três números e o BASE com a semana 1.

Repita. O BASE de hoje não será o BASE do mês que vem, e é assim que se evolui.

---

## 11. A nota do criador

*(Este trecho é do criador do programa, a ser escrito por ele.)*

O BlunderFind nasceu de uma frustração: jogar centenas de partidas sem saber **por que** eu perdia. O criador usa as
próprias partidas como cobaia: os erros dele ilustram este manual, e a meta dele de melhorar será **medida do mesmo
jeito que a sua**, com os mesmos números, e publicada seja qual for o resultado. Se o rating subir, ótimo; se não subir,
os números vão mostrar o que ainda não foi corrigido, e isso também é uma descoberta.

---

## Glossário

No programa, onde estes termos aparecem, há um **“?”** pequeno ao lado: clique nele para ver uma explicação curta.

- **Peça sem defesa:** uma peça sua que nenhuma outra peça sua protege. Se o adversário a captura, você não pode recapturar e perde a peça de graça.
- **Tática permitida:** tática é um lance forçado que ganha algo (um xeque, uma captura ou um ataque duplo). “Permitida” quer dizer que o seu lance deu essa chance ao adversário. O programa só diz que a resposta foi um xeque ou uma captura; não dá o nome do golpe.
- **Garfo:** um tipo de tática em que uma só peça ataca duas das suas ao mesmo tempo. Você só salva uma.
- **Levar mate:** a derrota veio de um xeque-mate, e não de ir perdendo material aos poucos.
- **A posição piorou, sem tática:** o lance não perdeu uma peça nem deu um golpe na hora; foi piorando a posição aos poucos. O engine vê o estrago, mas não há um erro óbvio para apontar. É a causa que o programa explica pior.
- **cp (centipeão):** 1/100 de peão. "Perda média de 69 cp" = cada lance piora a posição, em média, em 0,69 de peão.
- **+3:** o seu lado está com vantagem equivalente a três peões. Em partidas até 1800, quase sempre dá para ganhar.
- **Posição boa:** avaliação igual ou melhor para o seu lado (não pior que −1 peão).
- **Erro grave:** um lance que piora a posição em 3 peões ou mais (`??`).
- **Precisão estimada:** um número de 0 a 100 que resume o quanto os seus lances mantiveram a sua chance de vitória.
  É uma **estimativa**, parecida com a do Lichess, mas não é a mesma conta.
- **Variante:** partida jogada a partir de uma posição de outra partida (treino). Não entra nas estatísticas por padrão.
- **BASE:** o ponto fraco que afetou mais das suas partidas.
- **Ritmo:** o tempo de cada jogador na partida. "5+3" = 5 minutos mais 3 segundos por lance.
- **Avaliação do PGN:** a avaliação que já veio dentro do arquivo, feita por outro programa ou pelo site.
- **Análise do seu engine:** a análise feita pelo BlunderFind, no seu computador. Acrescenta o melhor lance e o top 3.
- **Aprofundar:** passar o seu engine por partidas que só tinham a avaliação do PGN. É opcional.
