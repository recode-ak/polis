#!/usr/bin/env bash
# Запуск: bash work/works/2026-12-30-release-deeds/probes/rollback/run.sh < /dev/null
# Дела ведёт агент на новом сервисе; читает их клиент из тега v0.26.0, потом сам сервис v0.26.0, потом снова новый.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../../../../.." && pwd)
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
# service — коммит main, что стоит на сервере; client — тег, как его ставят соседи.
unpack() {
  local to="$out/$1"; mkdir -p "$to/node_modules/@polis"
  git -C "$root" archive "$2" | tar -x -C "$to"
  for name in dmg-core dmg-ui open-users valibot; do
    ln -s "$(readlink -f "$root/node_modules/$name")" "$to/node_modules/$name"
  done
  for package in "$to"/platform/* "$to"/backend/* "$to"/runners/*; do
    [ -f "$package/package.json" ] || continue
    ln -s "$package" "$to/node_modules/$(bun -p "require('$package/package.json').name" < /dev/null)"
  done
}
unpack service 'v0.26.0^2'
unpack client v0.26.0
# Проверка данных — та, что в её же скрипте выкатки.
sed -n "/^readable() {/,/^}/p" "$out/service/scripts/deploy.sh" > "$out/readable.sh"
sed -n "/^readable() {/,/^}/p" "$root/scripts/deploy.sh" > "$out/readable-now.sh"
bun "$here/rollback.ts" "$root" "$out" < /dev/null
