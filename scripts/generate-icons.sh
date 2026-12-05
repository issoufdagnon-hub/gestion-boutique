#!/bin/bash
# Génère les icônes Android à partir de public/icon.svg
# Nécessite ImageMagick (convert) — disponible sur ubuntu-latest

set -e

SVG="public/icon.svg"
RESDIR="android/app/src/main/res"

echo "=== Génération des icônes Android ==="

# Supprimer les adaptive icons XML de Capacitor (ils ont priorité sur les PNG)
rm -rf "$RESDIR/mipmap-anydpi-v26"
echo "  ✗ Supprimé mipmap-anydpi-v26 (adaptive icons Capacitor)"

declare -A SIZES=(
  ["mipmap-mdpi"]=48
  ["mipmap-hdpi"]=72
  ["mipmap-xhdpi"]=96
  ["mipmap-xxhdpi"]=144
  ["mipmap-xxxhdpi"]=192
)

for dir in "${!SIZES[@]}"; do
  size=${SIZES[$dir]}
  mkdir -p "$RESDIR/$dir"
  convert -background "#1e40af" -density 384 "$SVG" -resize "${size}x${size}" -gravity center -extent "${size}x${size}" "PNG32:$RESDIR/$dir/ic_launcher.png"
  cp "$RESDIR/$dir/ic_launcher.png" "$RESDIR/$dir/ic_launcher_round.png"
  echo "  ✓ $dir → ${size}x${size}"
done

# Aussi remplacer le splash/icon foreground si présent
for dir in "${!SIZES[@]}"; do
  size=${SIZES[$dir]}
  if [ -f "$RESDIR/$dir/ic_launcher_foreground.png" ]; then
    convert -background "#1e40af" -density 384 "$SVG" -resize "${size}x${size}" -gravity center -extent "${size}x${size}" "PNG32:$RESDIR/$dir/ic_launcher_foreground.png"
    echo "  ✓ $dir/ic_launcher_foreground → ${size}x${size}"
  fi
done

echo "=== Icônes Android générées avec succès ==="
