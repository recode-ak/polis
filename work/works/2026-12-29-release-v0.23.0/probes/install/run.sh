#!/usr/bin/env bash
# Запуск из корня репо: bash work/works/2026-12-29-release-v0.23.0/probes/install/run.sh <новый каталог> < /dev/null
# Проба установки: выпуск из HEAD с тегом v0.23.0 в своей копии; чистый single на dmg-core 0.34.4 со своими операциями прошлой пробы и ещё одной, которая шлёт и правит минуты человека.
set -euo pipefail
root=$PWD; here=$root/work/works/2026-12-29-release-v0.23.0/probes/install; out=$1
mkdir "$out"; dmg=$root/node_modules/.bin/dmg-core
git clone -q --no-hardlinks "$root" "$out/pkg"; cd "$out/pkg"
git config user.name probe; git config user.email probe@example.com
git branch -f release v0.22.0
bun "$dmg" release-tree --branch release HEAD | tail -1
bun "$dmg" release-tree --verify release; echo "  из $(git rev-parse HEAD), verify $?"
git tag v0.23.0 release
mkdir "$out/single"; cd "$out/single"; echo '{ "name": "single" }' > package.json
{ bun add "dmg-core@git+ssh://git@github.com/recode-ak/dmg-core.git#v0.34.4"
  bunx dmg-core init --profile single; bun install
  bunx dmg-core gen module shop --write; bunx dmg-core gen aggregate shop.order --write
  for uc in create show-work split-goal mark-goal send-minutes; do bunx dmg-core gen uc shop.order $uc --write; done
  python3 -I "$here/wire.py" single single "git+file://$out/pkg#v0.23.0"
  bun install; bunx biome check --write .; bun run docs:gen; } > setup.log 2>&1
code=0; bunx tsc --noEmit || code=$?; echo "single, dmg-core 0.34.4: tsc $code"
code=0; bun run check > check.log 2>&1 || code=$?; echo "  check $code; $(grep -hoE '[0-9]+ (pass|fail)$' check.log | xargs)"
for name in dmg-core dmg-ui open-users open-polis; do
  echo "  копий $name: $(find . -path "*/node_modules/$name" -print0 | xargs -0 -r -n1 realpath | sort -u | wc -l)"
done
ls node_modules/open-polis/docs/guides/connect-minutes.md; grep '"version"' node_modules/open-polis/package.json
