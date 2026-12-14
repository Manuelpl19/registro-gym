#!/bin/sh
# Compila con Vite y deja el resultado en la raíz, que es lo que sirve GitHub Pages.
set -e
cd "$(dirname "$0")/.."
cp index.template.html index.html
npm run build
rm -rf assets
cp -R dist/assets assets
cp dist/index.html index.html
cp dist/manifest.webmanifest manifest.webmanifest
cp dist/icon.svg icon.svg
cp dist/sw.js sw.js
echo "Build listo en la raíz del repositorio."
