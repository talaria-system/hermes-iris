#!/bin/sh
# Gera site/capa.png (1400x1400) e site/previa.png (1200x630) com o Edge sem interface.
# Uso, na raiz do projeto: sh docs/decisoes/imagens/gerar-imagens.sh   (ver docs/decisoes/2026-12-visual.md)
EDGE="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
LOGO="${LOGO_TALARIA:-C:/Users/hivan/Documents/Workspace/Talaria/Site/assets/logos/talaria-assinatura-fundo-escuro.svg}"
DIR="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
mkdir -p "$DIR/../../../site"
LOGO_URL="file:///$LOGO"
for f in capa previa; do
  sed "s#LOGO_URL#$LOGO_URL#" "$DIR/$f.html" > "$DIR/.$f.tmp.html"
  [ $f = capa ] && L=1400 && A=1400 || { L=1200; A=630; }
  "$EDGE" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=$L,$A --screenshot="$DIR/../../../site/$f.png" "file:///$DIR/.$f.tmp.html" >/dev/null 2>&1
  rm -f "$DIR/.$f.tmp.html"
done
