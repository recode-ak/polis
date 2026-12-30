#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-30-work-not-lost/probes/install/run.sh <новый каталог> <репо приложения с экранами> <его коммиты…> < /dev/null
# Проба установки: выпуск из HEAD с тегом v0.28.0 в своей копии; чистые single и monorepo на паре выпуска, single на нижней границе ядра; приложение с экранами на каждом из своих коммитов.
set -euo pipefail
root=$PWD; out=$1; screens=$2; shift 2
wire=$root/work/works/2026-12-30-release-v0.27.0/probes/install/wire.py
mkdir "$out"; dmg=$root/node_modules/.bin/dmg-core
git clone -q --no-hardlinks "$root" "$out/pkg"; cd "$out/pkg"
git config user.name probe; git config user.email probe@example.com
# Раздел версии в журнале и номер ставит выпуск; здесь — в копии.
sed -i 's/"version": "0.27.0"/"version": "0.28.0"/' package.json
sed -i '0,/^## Готовится$/s//## Готовится\n\n## [0.28.0] — 2026-12-30/' CHANGELOG.md
git commit -qam 'выпуск для пробы'
git branch -f release v0.27.0
bun "$dmg" release-tree --branch release HEAD | tail -1
bun "$dmg" release-tree --verify release; echo "  из $(git rev-parse HEAD), verify $?"
echo "  в пакете тестового: $(git ls-tree -r --name-only release | grep -cE '\.(test|fixture|fake)\.ts$|/testing\.ts$' || true)"
git tag v0.28.0 release
pkg="git+file://$out/pkg#v0.28.0"
copies() { # живые копии пакета: на что ссылаются node_modules, без остатков в .bun
  for name in dmg-core dmg-ui open-users open-polis; do
    echo "  $name: $(find . -path "*/node_modules/$name" -print0 | xargs -0 -r -n1 realpath | sort -u | wc -l)"
  done
}
for app in "single 0.35.1 single" "mono 0.35.1 monorepo" "low 0.34.2 single"; do
  read -r name core profile <<< "$app"
  mkdir "$out/$name"; cd "$out/$name"; echo "{ \"name\": \"$name\" }" > package.json
  { bun add "dmg-core@git+ssh://git@github.com/recode-ak/dmg-core.git#v$core"
    bunx dmg-core init --profile "$profile"; bun install
    bunx dmg-core gen module shop --write; bunx dmg-core gen aggregate shop.order --write
    for uc in create show-work split-goal mark-goal; do bunx dmg-core gen uc shop.order $uc --write; done
    python3 -I "$wire" "$profile" "$name" "$pkg"
    bun install; bunx biome check --write .; bun run docs:gen; } > setup.log 2>&1 || echo "$name: подготовка упала, setup.log"
  code=0; bunx tsc --noEmit || code=$?; echo "$name, dmg-core $core: tsc $code"
  code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code"; copies
done
for commit in "$@"; do
  git clone -q --no-hardlinks "$screens" "$out/screens-$commit"; cd "$out/screens-$commit"
  git switch -q --detach "$commit"
  sed -i "s|git+ssh://git@github.com/recode-ak/polis.git#v[0-9.]*|$pkg|" $(git ls-files '*package.json')
  { bun install; bun run docs:gen; } > setup.log 2>&1 || echo "$commit: подготовка упала, setup.log"
  code=0; bunx tsc --noEmit || code=$?; echo "с экранами $commit, $(grep -o 'dmg-[a-z]*.git#v[0-9.]*' package.json | tr '\n' ' '): tsc $code"
  code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code"; copies
done
