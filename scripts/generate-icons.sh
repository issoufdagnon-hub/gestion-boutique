#!/bin/bash
# Génère les icônes Android à partir de public/icon.svg
# Nécessite ImageMagick (convert) — disponible sur ubuntu-latest

SVG="public/icon.svg"
RESDIR="android/app/src/main/res"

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
  convert -background none -density 384 "$SVG" -resize "${size}x${size}" "$RESDIR/$dir/ic_launcher.png"
  # Copier aussi en round (Android adaptatif)
  cp "$RESDIR/$dir/ic_launcher.png" "$RESDIR/$dir/ic_launcher_round.png"
  echo "  ✓ $dir → ${size}x${size}"
done

# Icône foreground pour adaptive icon
mkdir -p "$RESDIR/mipmap-xxxhdpi"
convert -background none -density 384 "$SVG" -resize "432x432" -gravity center -extent "432x432" "$RESDIR/mipmap-xxxhdpi/ic_launcher_foreground.png"

echo "Icônes Android générées avec succès."
