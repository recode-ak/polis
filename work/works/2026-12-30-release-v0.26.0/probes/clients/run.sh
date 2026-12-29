#!/usr/bin/env bash
# Запуск: bash work/works/2026-12-30-release-v0.26.0/probes/clients/run.sh [корень проверяемого кода] < /dev/null
# Данные пишет сервис v0.25.1; дальше прежние клиенты на новом сервисе, неделя, откат на v0.25.1, новый клиент на прежнем сервисе и снова новый.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "${1:-$PWD}" && pwd)
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
tags=(v0.22.0 v0.23.0 v0.24.0 v0.25.0 v0.25.1)
for tag in "${tags[@]}"; do
  old="$out/$tag"; mkdir -p "$old/node_modules/@polis"
  # Второй родитель тега: в самом теге нет стендов тестов.
  git archive "$tag^2" | tar -x -C "$old"
  for name in dmg-core dmg-ui open-users valibot; do
    ln -s "$(readlink -f "$root/node_modules/$name")" "$old/node_modules/$name"
  done
  for package in "$old"/platform/* "$old"/backend/*; do
    [ -f "$package/package.json" ] || continue
    ln -s "$package" "$old/node_modules/$(bun -p "require('$package/package.json').name" < /dev/null)"
  done
done
cp "$here/clients.ts" "$root/connect/src/zz-clients-probe.ts"; trap 'rm -rf "$out" "$root/connect/src/zz-clients-probe.ts"' EXIT
bun "$root/connect/src/zz-clients-probe.ts" "$out" "${tags[@]}" < /dev/null
