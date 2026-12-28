#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-29-nested-goals/probes/old-code.sh < /dev/null
# Перенос стадий на выдуманных данных, затем их чтение клиентом v0.18.0 и целиком кодом ступеньки 5690895f.
set -euo pipefail
root=$PWD
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
# Прежний код — рядом, со своими пакетами polis и общими зависимостями.
lay() {
  local old="$out/$1" package name
  mkdir -p "$old/node_modules/@polis"
  git archive "$2" | tar -x -C "$old"
  for name in dmg-core dmg-ui open-users valibot; do
    ln -s "$(readlink -f "$root/node_modules/$name")" "$old/node_modules/$name"
  done
  for package in "$old"/platform/* "$old"/backend/*; do
    [ -f "$package/package.json" ] || continue
    name=$(bun -p "require('$package/package.json').name" < /dev/null)
    ln -s "$package" "$old/node_modules/$name"
  done
}
# Второй родитель тега: в самом теге нет стендов тестов.
lay tag 'v0.18.0^2'
lay step 5690895f
bun "$root/work/works/2026-12-29-nested-goals/probes/old-code.ts" "$out/tag" "$out/step" < /dev/null
