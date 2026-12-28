#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-28-person-participations/probes/old-tag.sh v0.12.0 < /dev/null
# Раскладывает прежний тег во временный каталог и сводит его с нынешним кодом: старый клиент — новый сервис и наоборот.
set -euo pipefail
root=$PWD
old=$(mktemp -d)
trap 'rm -rf "$old"' EXIT
# Второй родитель тега: код тот же, а в самом теге нет стендов тестов.
git archive "$1^2" | tar -x -C "$old"
mkdir -p "$old/node_modules/@polis"
for name in dmg-core dmg-ui open-users valibot; do
  ln -s "$(readlink -f "$root/node_modules/$name")" "$old/node_modules/$name"
done
for package in "$old"/platform/* "$old"/backend/*; do
  [ -f "$package/package.json" ] || continue
  name=$(bun -p "require('$package/package.json').name" < /dev/null)
  ln -s "$package" "$old/node_modules/$name"
done
bun "$root/work/works/2026-12-28-person-participations/probes/old-tag.ts" "$old" < /dev/null
