#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-29-release-v0.21.0/probes/install/run.sh <новый каталог> <репо приложения с экранами> [ветка] < /dev/null
# Проба установки: выпуск из HEAD с тегом v0.21.0 в своей копии; чистые single и monorepo, single на наименьшей dmg-core 0.34.2 — у каждого своя операция с чтениями, в том числе итога дня, своя с действиями и своя с меткой; копия приложения с экранами.
set -euo pipefail
root=$PWD; here=$root/work/works/2026-12-29-release-v0.21.0/probes/install; out=$1; screens=$2
mkdir "$out"; dmg=$root/node_modules/.bin/dmg-core
git clone -q --no-hardlinks "$root" "$out/pkg"; cd "$out/pkg"
git config user.name probe; git config user.email probe@example.com
git branch -f release v0.20.0
bun "$dmg" release-tree --branch release HEAD | tail -1
bun "$dmg" release-tree --verify release; echo "  из $(git rev-parse HEAD), verify $?"
git tag v0.21.0 release
pkg="git+file://$out/pkg#v0.21.0"
copies() { # живые копии пакета: на что ссылаются node_modules, без остатков в .bun
  for name in dmg-core dmg-ui open-users open-polis; do
    echo "  $name: $(find . -path "*/node_modules/$name" -print0 | xargs -0 -r -n1 realpath | sort -u | wc -l)"
  done
}
for app in "single 0.34.4 single" "mono 0.34.4 monorepo" "low 0.34.2 single"; do
  read -r name core profile <<< "$app"
  mkdir "$out/$name"; cd "$out/$name"; echo "{ \"name\": \"$name\" }" > package.json
  { bun add "dmg-core@git+ssh://git@github.com/recode-ak/dmg-core.git#v$core"
    bunx dmg-core init --profile "$profile"; bun install
    bunx dmg-core gen module shop --write; bunx dmg-core gen aggregate shop.order --write
    for uc in create show-work split-goal mark-goal; do bunx dmg-core gen uc shop.order $uc --write; done
    python3 -I "$here/wire.py" "$profile" "$name" "$pkg"
    bun install; bunx biome check --write .; bun run docs:gen; } > setup.log 2>&1
  code=0; bunx tsc --noEmit || code=$?; echo "$name, dmg-core $core: tsc $code"
  code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code"; copies
done
git clone -q --no-hardlinks ${3:+--branch "$3"} "$screens" "$out/screens"; cd "$out/screens"
sed -i "s|git+ssh://git@github.com/recode-ak/polis.git#v[0-9.]*|$pkg|" $(git ls-files '*package.json')
{ bun install; bun run docs:gen; } > setup.log 2>&1
code=0; bunx tsc --noEmit || code=$?; echo "с экранами $(git rev-parse --short HEAD), $(grep -o 'dmg-core.git#v[0-9.]*' package.json | head -1): tsc $code"
code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code"; copies
