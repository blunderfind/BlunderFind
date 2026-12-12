#!/usr/bin/env bash
# Cria o atalho "Atualizar BlunderFind" (menu de aplicativos e área de trabalho). Rode uma vez, neste computador:
#   bash scripts/criar-atalho-atualizar.sh
raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APPS="$HOME/.local/share/applications"
mkdir -p "$APPS"

cat > "$APPS/blunderfind-atualizar.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Atualizar BlunderFind
Comment=Baixa as novidades do BlunderFind do GitHub
Exec=/bin/bash "$raiz/scripts/atualizar.sh"
Path=$raiz
Icon=$raiz/assets/icone.png
Terminal=true
Categories=Game;BoardGame;
EOF

DESK="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
[ -n "$DESK" ] || DESK="$HOME/Desktop"
mkdir -p "$DESK"
cp "$APPS/blunderfind-atualizar.desktop" "$DESK/blunderfind-atualizar.desktop"
chmod +x "$DESK/blunderfind-atualizar.desktop"
gio set "$DESK/blunderfind-atualizar.desktop" metadata::trusted true 2>/dev/null || true
echo "Pronto. Atalho \"Atualizar BlunderFind\" criado no menu de aplicativos e em: $DESK"
