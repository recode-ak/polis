#!/usr/bin/env bash
# Запуск из корня репо, после run.sh: bash work/works/2026-12-30-work-not-lost/probes/install/low-screens.sh <его каталог> <репо приложения с экранами> <коммит> [прежний коммит] < /dev/null
# Приложение с экранами на нижней границе пары: v0.34.2 и v0.64.0. Прежний коммит — контроль: его ошибки те же и на вышедшем v0.27.0.
set -euo pipefail
out=$1; screens=$2; commit=$3; old=${4:-}
try() { # каталог, коммит, правка package.json, что запустить
  git clone -q --no-hardlinks "$screens" "$out/$1"; cd "$out/$1"; git switch -q --detach "$2"
  sed -i "$3" $(git ls-files '*package.json')
  { bun install; bun run docs:gen; } > setup.log 2>&1 || echo "$1: подготовка упала, setup.log"
  echo "$1: $2, $(for p in dmg-core dmg-ui; do bun -p "'$p ' + require('$p/package.json').version"; done | tr '\n' ' ')"
  code=0; bunx tsc --noEmit > tsc.log 2>&1 || code=$?; echo "  tsc $code, ошибок $(grep -c '^[^ ].*error TS' tsc.log || true)"
  grep '^[^ ].*error TS' tsc.log | cut -d: -f1 || true
}
polis="s|git+ssh://git@github.com/recode-ak/polis.git#v[0-9.]*"
try low-screens "$commit" "$polis|git+file://$out/pkg#v0.28.0|; s|dmg-core.git#v[0-9.]*|dmg-core.git#v0.34.2|; s|dmg-ui.git#v[0-9.]*|dmg-ui.git#v0.64.0|"
code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code"
[ -z "$old" ] || try control "$old" "$polis|git+ssh://git@github.com/recode-ak/polis.git#v0.27.0|"
