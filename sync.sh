#!/bin/sh
# Kopiuje pliki wspólne do web/, desktop/app/ i android/app/src/main/assets/
cd "$(dirname "$0")"
for d in web desktop/app android/app/src/main/assets; do
  rm -rf "$d"; mkdir -p "$d"
  cp -r shared/* "$d/"
done
