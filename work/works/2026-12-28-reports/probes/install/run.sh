#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-28-reports/probes/install/run.sh <новый каталог> <репо приложения с экранами> < /dev/null
# Проба установки: выпуск из HEAD в своей копии, приложения без dmg-ui на 0.34.3 и на нижней границе 0.34.2, копия приложения с экранами.
set -euo pipefail
root=$PWD; here=$root/work/works/2026-12-28-reports/probes/install; out=$1; screens=$2
mkdir "$out"; dmg=$root/node_modules/.bin/dmg-core
git clone -q --no-hardlinks "$root" "$out/pkg"; cd "$out/pkg"
git config user.name probe; git config user.email probe@example.com
sed -i 's/^## Готовится$/## Готовится\n\n## [0.17.99] — 2026-12-28/' CHANGELOG.md
sed -i 's/"version": "[0-9.]*"/"version": "0.17.99"/' package.json
git commit -qam проба; bun "$dmg" release-tree --branch release HEAD > /dev/null
git tag v0.17.99 release
pkg="git+file://$out/pkg#v0.17.99"
copies() { # живые копии пакета: на что ссылаются node_modules, без остатков в .bun
  for name in dmg-core dmg-ui open-users; do
    echo "  $name: $(find . -path "*/node_modules/$name" -print0 | xargs -0 -r -n1 realpath | sort -u | wc -l)"
  done
}
bun install --frozen-lockfile > /dev/null 2>&1; echo "polis, чистая установка"; copies
for app in "single 0.34.3" "low 0.34.2"; do
  read -r name core <<< "$app"
  mkdir "$out/$name"; cd "$out/$name"; echo "{ \"name\": \"$name\" }" > package.json
  { bun add "dmg-core@git+ssh://git@github.com/recode-ak/dmg-core.git#v$core"
    bunx dmg-core init --profile single; bun add "open-polis@$pkg"
    python3 -I "$here/wire.py" "$name"; bunx biome check --write .; bun run docs:gen; } > setup.log 2>&1
  code=0; bunx tsc --noEmit || code=$?; echo "$name, dmg-core $core: tsc $code"
  code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code"; copies
done
git clone -q --no-hardlinks "$screens" "$out/screens"; cd "$out/screens"
sed -i "s|git+ssh://git@github.com/recode-ak/polis.git#v[0-9.]*|$pkg|" package.json
{ bun install; bun run docs:gen; } > setup.log 2>&1
code=0; bunx tsc --noEmit || code=$?; echo "с экранами, $(grep -o 'dmg-core.git#v[0-9.]*' package.json | head -1): tsc $code"
code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code"; copies
