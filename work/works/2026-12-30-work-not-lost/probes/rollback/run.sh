#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-30-work-not-lost/probes/rollback/run.sh <новый каталог> [прежний коммит] < /dev/null
# Возврат сервиса: новая версия поработала, прежняя прочла те же файлы и работала дальше, потом снова новая. Каждая — в своей копии, на своей паре dmg, своим процессом; люди, шина и модель — четвёртым.
set -euo pipefail
root=$PWD; out=$1; old=${2:-e9a6f2c1}; here=work/works/2026-12-30-work-not-lost/probes/rollback
mkdir "$out" "$out/data"
install() {
  git clone -q --no-hardlinks "$root" "$out/$1"; cd "$out/$1"; git switch -q --detach "$2"
  bun install --frozen-lockfile > "$out/$1-install.log" 2>&1
  mkdir -p "$here"; cp "$root/$here/"*.ts "$here/"; ln -s "$out/data" data
  # Проверка данных — та, что в её же скрипте выкатки.
  sed -n '/^readable() {/,/^}/p' scripts/deploy.sh > "$out/$1-readable.sh"
  echo "$1: $(git rev-parse --short HEAD), $(for p in core ui; do bun -p "'dmg-$p ' + require('dmg-$p/package.json').version"; done | tr '\n' ' ')"
}
install now "$(git rev-parse HEAD)"; install before "$old"
cd "$out/now"; bun "$here/stubs.ts" > "$out/stubs.url" & stubs=$!
trap 'kill $stubs' EXIT
until [ -s "$out/stubs.url" ]; do sleep 0.1; done
export OUT=$out STUBS=$(cat "$out/stubs.url") APP_MODE=production APP_PORT=0 INTAKE_PORT=0
code=0
for turn in "now 1" "before 2" "now 3"; do
  read -r version round <<< "$turn"; cd "$out/$version"
  if [ "$round" != 1 ]; then
    BUN=bun bash -euc ". '$out/$version-readable.sh'; readable" && echo "readable из deploy.sh, $version: данные читаются" || { echo "НЕТ readable, $version"; code=1; }
  fi
  APP_DATA_DIR=$out/data bun "$here/phase.ts" "$version" "$round" || code=1
done
echo "итог: код $code"; exit $code
