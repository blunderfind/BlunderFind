#!/usr/bin/env bash
# Builds the Linux portable package of BlunderFind: a folder with the Electron runtime and the compiled app, in a .tar.gz.
# It needs no Node: the app is compiled beforehand (npm run build) and only copied here.
#
# Usage: scripts/package-linux.sh <electron-dist> <app-folder> <output-folder>
#   <electron-dist>  the linux-x64 Electron runtime (node_modules/electron/dist of a Linux install, same version as the build)
#   <app-folder>     a folder with package.json and the compiled out/ folder (without the .map files)
#   <output-folder>  where BlunderFind-linux-x64/ and BlunderFind-linux-x64.tar.gz are written
set -euo pipefail

dist="${1:?usage: package-linux.sh <electron-dist> <app-folder> <output-folder>}"
app="${2:?usage: package-linux.sh <electron-dist> <app-folder> <output-folder>}"
saida="${3:?usage: package-linux.sh <electron-dist> <app-folder> <output-folder>}"
raiz="$(cd "$(dirname "$0")/.." && pwd)"
nome="BlunderFind-linux-x64"
dest="$saida/$nome"

[ -x "$dist/electron" ] || { echo "Electron runtime not found in $dist" >&2; exit 1; }
[ -f "$app/package.json" ] && [ -d "$app/out" ] || { echo "$app must hold package.json and out/" >&2; exit 1; }

rm -rf "$dest"
mkdir -p "$dest"

# the runtime: only the languages the app needs, and without Electron's default screen
cp -a "$dist"/. "$dest"/
rm -f "$dest/resources/default_app.asar"
find "$dest/locales" -name '*.pak' ! -name 'en-US.pak' ! -name 'pt-BR.pak' ! -name 'pt-PT.pak' -delete
mv "$dest/electron" "$dest/BlunderFind"

# the app itself
mkdir -p "$dest/resources/app"
cp -a "$app"/. "$dest/resources/app"/

cat > "$dest/portable.txt" <<'TXT'
BlunderFind - portable version

This file makes the program keep your games, analyses and settings in the "data" folder next to it.
To carry BlunderFind with your data (on a USB stick, for example), copy this whole folder.
To use the default data folder (~/.config/blunderfind) instead, delete this file.

The engines (Stockfish, Maia, Lc0...) are not included: in "Engines", choose the folder where they are.

Start it with ./blunderfind.sh
TXT

cat > "$dest/blunderfind.sh" <<'SH'
#!/usr/bin/env sh
# Starts BlunderFind. --no-sandbox is needed when the system does not let Chromium use its sandbox without root
# (for example Ubuntu 24.04 restricts unprivileged user namespaces). The app only opens local files and pages.
cd "$(dirname "$0")" && exec ./BlunderFind --no-sandbox "$@"
SH
chmod +x "$dest/blunderfind.sh" "$dest/BlunderFind"

for f in LICENSE README.md PRIVACY.md SOURCE.txt; do [ -f "$raiz/$f" ] && cp "$raiz/$f" "$dest/" || true; done
# the user manual beside the program (it comes compiled inside the app folder)
cp "$app"/out/*.pdf "$dest/" 2>/dev/null || true

(cd "$saida" && tar czf "$nome.tar.gz" "$nome")
echo "Done: $saida/$nome.tar.gz ($(du -h "$saida/$nome.tar.gz" | cut -f1))"
