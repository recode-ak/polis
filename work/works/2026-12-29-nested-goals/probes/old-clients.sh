#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-29-nested-goals/probes/old-clients.sh < /dev/null
# Выдуманные данные пишет код v0.24.0 целиком; читают их клиенты прежних тегов — через нынешний сервис.
set -euo pipefail
root=$PWD
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
tags=(v0.20.0 v0.21.0 v0.23.0 v0.24.0)
# Прежний код — рядом, со своими пакетами polis и общими зависимостями.
lay() {
  local old="$out/$1" package name
  mkdir -p "$old/node_modules/@polis"
  # Второй родитель тега: в самом теге нет стендов тестов.
  git archive "$1^2" | tar -x -C "$old"
  for name in dmg-core dmg-ui open-users valibot; do
    ln -s "$(readlink -f "$root/node_modules/$name")" "$old/node_modules/$name"
  done
  for package in "$old"/platform/* "$old"/backend/*; do
    [ -f "$package/package.json" ] || continue
    name=$(bun -p "require('$package/package.json').name" < /dev/null)
    ln -s "$package" "$old/node_modules/$name"
  done
}
for tag in "${tags[@]}"; do lay "$tag"; done
for probe in old-clients old-agents; do
  bun "$root/work/works/2026-12-29-nested-goals/probes/$probe.ts" "$out" "${tags[@]}" < /dev/null
done
