#!/usr/bin/env bash
# Снимок компаний и проектов — контракт бэкапа (backup.contract), SDK — server-ops.
#
# Файлы данных заменяются целиком (rename), поэтому копия при работающих
# сервисе и команде — всегда целый файл. Копии людей и журнал операций не входят.
#
#   bash scripts/backup.sh [причина]          # scheduled, pre-deploy, manual…
#   bash scripts/backup.sh --verify <снимок>
#
# Коды: 0 — снимок создан, 10 — данные те же, что в последнем снимке, или их ещё
# не было, 1 — ошибка.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
# shellcheck source=/dev/null
source "${BACKUP_SDK_DIR:-${HOME}/server-ops}/lib/backup-contract.sh"

POLIS="data/polis.polis.json"
PROJECTS="data/projects.project.json"

fail() {
  echo "❌ $*" >&2
  exit 1
}

# «<компаний> <проектов>» в каталоге; файла нет — 0, не список — ошибка.
counts() {
  python3 -c 'import json, os, sys
def count(path):
    rows = json.load(open(path)) if os.path.exists(path) else []
    assert isinstance(rows, list)
    return len(rows)
print(*(count(os.path.join(sys.argv[1], name)) for name in sys.argv[2:]))' "$1" "$POLIS" "$PROJECTS" 2>/dev/null
}

# Сколько записей первого каталога нет во втором: «<компаний> <проектов>».
lost() {
  python3 -c 'import json, os, sys
def ids(root, name):
    path = os.path.join(root, name)
    return {row["uuid"] for row in json.load(open(path))} if os.path.exists(path) else set()
print(*(len(ids(sys.argv[1], name) - ids(sys.argv[2], name)) for name in sys.argv[3:]))' "$1" "$2" "$POLIS" "$PROJECTS"
}

# Последний снимок, который читается; имена каталогов — по времени.
latest() {
  local manifest snap
  while IFS= read -r manifest; do
    snap="${manifest%/manifest.json}"
    if [ -e "$snap/$POLIS" ] && counts "$snap" >/dev/null; then
      echo "$snap"
      return
    fi
  done < <(find db-backups -mindepth 2 -maxdepth 2 -name manifest.json | sort -r)
}

# Заводили ли здесь запись: до первого снимка это помнит только журнал операций.
made() {
  grep -qs "\"module\":\"$1\",\"op\":\"$2\".*\"result\":{\"ok\":true" data/oplog/*.jsonl
}

verify() {
  local snap="${1%/}" now
  # На битом манифесте SDK отвечает «цел».
  python3 -c 'import json, sys
files = json.load(open(sys.argv[1] + "/manifest.json"))["files"]
assert any(f["path"] == sys.argv[2] for f in files)' "$snap" "$POLIS" 2>/dev/null ||
    fail "манифест не читается или без компаний: $snap"
  bc_verify_snapshot "$snap" || fail "снимок повреждён: $snap"
  now="$(counts "$snap")" || fail "данные в снимке не читаются: $snap"
  echo "Снимок цел: компаний — ${now% *}, проектов — ${now#* }"
}

case "${1:-}" in
  --verify)
    verify "${2:?укажи каталог снимка}"
    exit
    ;;
  -*) fail "неизвестная опция: $1" ;;
esac

# Менялись ли данные, решаем сами: SDK следит за одним файлом, а их два.
bc_begin --service open-polis --type files --backup-dir db-backups \
  --reason "${1:-manual}" --trigger "${BC_TRIGGER:-service}"
LAST="$(latest)"
SNAP="$(bc_new_snapshot)"
# Недоделанный снимок не остаётся: его приняли бы за настоящий.
trap 'rm -rf "${SNAP:?}"' EXIT
# Сначала проекты: проект заводят после его компании, значит, она в снимке будет.
for file in "$PROJECTS" "$POLIS"; do
  if [ -e "$file" ]; then cp -p "$file" "$SNAP/data/"; fi
done

# Компании и проекты не удаляют: нет прежней записи — потеря, даже если вместо
# неё завели новую. Снимок с потерей вытеснил бы целые.
LOST="docs/guides/deploy.md, «Данных не стало»"
NOW="$(counts "$SNAP")" || fail "файл компаний или проектов не читается — $LOST"
GONE="0 0"
if [ -n "$LAST" ]; then GONE="$(lost "$LAST" "$SNAP")" || fail "записи без uuid — $LOST"; fi
if [ "$GONE" != "0 0" ]; then
  fail "пропали записи снимка $LAST: компаний — ${GONE% *}, проектов — ${GONE#* }. $LOST"
fi
if [ "${NOW% *}" = 0 ] && made polis registerPolis; then
  fail "компании здесь заводили, а их нет — $LOST"
fi
if [ "${NOW#* }" = 0 ] && made projects createProject; then
  fail "проекты здесь заводили, а их нет — $LOST"
fi

if [ "$NOW" = "0 0" ]; then
  echo "⏭️  Компаний ещё не заводили"
  exit 10
fi
if [ -n "$LAST" ] && diff -rq "$LAST/data" "$SNAP/data" >/dev/null; then
  echo "⏭️  Данные те же, что в снимке $LAST"
  exit 10
fi

bc_finalize "$SNAP" >/dev/null
verify "$SNAP"
trap - EXIT
echo "✅ Снимок: $SNAP"
