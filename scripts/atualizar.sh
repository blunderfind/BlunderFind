#!/usr/bin/env bash
# Atualiza o BlunderFind neste computador (Linux). Roda a partir de um clone do git do projeto:
#   1. baixa as novidades do GitHub (git pull);  2. instala as dependências se mudaram;  3. compila o programa;
#   4. troca o código do programa dentro do pacote que o atalho abre (padrão: ~/BlunderFind-atual).
# Os seus dados (partidas, análises, anotações) não são tocados: ficam em ~/.config/blunderfind.
# A versão anterior do código fica em <pacote>/resources/app.anterior, para voltar atrás se preciso.
# Outro pacote: BLUNDERFIND_INSTALACAO=/caminho scripts/atualizar.sh
set -uo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$raiz" || exit 1
# o Node deste computador fica em ~/node (como no atalho do programa)
export PATH="$HOME/node/bin:$PATH"
instalacao="${BLUNDERFIND_INSTALACAO:-$HOME/BlunderFind-atual}"

pausa() { if [ -t 0 ]; then echo; read -r -p "Aperte Enter para fechar..." _; fi; }
falha() { echo; echo "ERRO: $1" >&2; pausa; exit 1; }

echo "Atualizando o BlunderFind (código em $raiz)"
[ -d .git ] || falha "esta pasta não é um repositório git."
command -v git >/dev/null 2>&1 || falha "o git não está instalado."

# mudanças feitas aqui, e não salvas, poderiam se misturar com o que vem do GitHub
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  git status --short
  falha "há arquivos modificados neste computador. Não mexi em nada: guarde ou descarte essas mudanças e rode de novo."
fi

antes="$(git rev-parse HEAD)"
git pull --ff-only || falha "não consegui baixar as novidades (sem internet, sem acesso ao repositório ou o histórico não bate)."
depois="$(git rev-parse HEAD)"

if [ "$antes" = "$depois" ]; then
  echo
  echo "Já estava atualizado."
else
  echo
  echo "Novidades:"
  git log --oneline "$antes..$depois"
fi

# dependências: só se o package.json ou o lock mudaram, ou se nunca foram instaladas.
# O Electron já está dentro do pacote, então não baixo outro.
if [ ! -d node_modules ] || { [ "$antes" != "$depois" ] && ! git diff --quiet "$antes" "$depois" -- package.json package-lock.json; }; then
  command -v npm >/dev/null 2>&1 || falha "o npm não foi encontrado (esperado em ~/node/bin)."
  echo
  echo "Instalando as dependências (npm install)..."
  ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install || falha "o npm install falhou."
fi

command -v node >/dev/null 2>&1 || falha "o node não foi encontrado (esperado em ~/node/bin)."
echo
echo "Compilando..."
node build.mjs || falha "a compilação falhou. O programa instalado continua como estava."

# troca o código dentro do pacote
if [ ! -f "$instalacao/blunderfind.sh" ] || [ ! -d "$instalacao/resources/app" ]; then
  echo
  echo "Compilei, mas não achei o pacote do programa em $instalacao (para outro lugar: BLUNDERFIND_INSTALACAO=...)."
  echo "Nada foi trocado."
  pausa
  exit 0
fi

# o Electron do pacote precisa ser o mesmo do projeto; se subiu de versão, não basta trocar o código
esperada="$(node -p "require('./node_modules/electron/package.json').version" 2>/dev/null || true)"
no_pacote="$(tr -d '[:space:]' < "$instalacao/version" 2>/dev/null || true)"
if [ -n "$esperada" ] && [ -n "$no_pacote" ] && [ "$esperada" != "$no_pacote" ]; then
  falha "o projeto agora usa o Electron $esperada e o pacote tem o $no_pacote. Só trocar o código não basta: é preciso gerar o pacote completo de novo. Nada foi trocado."
fi

# não se troca o código de um programa aberto
if command -v pgrep >/dev/null 2>&1 && pgrep -x BlunderFind >/dev/null 2>&1; then
  falha "o BlunderFind está aberto. Feche-o e rode de novo. Nada foi trocado."
fi

app="$instalacao/resources/app"
novo="$instalacao/resources/app.novo"
anterior="$instalacao/resources/app.anterior"
rm -rf "$novo"
mkdir -p "$novo" || falha "não consegui criar $novo."
node -e 'const p=require("./package.json");require("fs").writeFileSync(process.argv[1],JSON.stringify({name:p.name,version:p.version,main:"out/main.js",license:p.license},null,2))' "$novo/package.json" || falha "não consegui montar o package.json do pacote."
cp -a out "$novo/out" || falha "não consegui copiar o código compilado."
find "$novo/out" -name '*.map' -delete
rm -rf "$anterior"
mv "$app" "$anterior" || falha "não consegui guardar a versão anterior."
if ! mv "$novo" "$app"; then
  mv "$anterior" "$app"
  falha "não consegui colocar a versão nova. Voltei a anterior."
fi

echo
echo "Pronto: o programa em $instalacao foi atualizado."
echo "Abra o BlunderFind pelo atalho de sempre. A versão anterior ficou em resources/app.anterior."
# se a versão do cache do perfil mudou, a primeira abertura relê as análises salvas (não reanalisa nada)
if [ "$antes" != "$depois" ] && git diff "$antes" "$depois" -- src/core/profile.ts | grep -q '^+export const PROFILE_VERSION'; then
  echo "Na primeira abertura ele vai reler as análises salvas para refazer o perfil, o que pode levar alguns minutos."
fi
pausa
