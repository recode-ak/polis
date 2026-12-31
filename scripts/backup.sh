#!/usr/bin/env bash
# Снимок компаний, проектов, задач, их событий, сессий, записей работы,
# отчётов, анкет, мероприятий и ловушек — контракт бэкапа (backup.contract), SDK — server-ops.
#
# Файлы JSON заменяются целиком (rename), а базы пишут на месте, поэтому базу
# копирует сам SQLite (VACUUM INTO): копия при работающих сервисе и команде —
# всегда целая. Копии людей и журнал операций не входят, и outgoing.db тоже:
# возвращённая из снимка, она повторила бы приложениям старые события.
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
TASKS="data/projects.task.json"
SESSIONS="data/artifacts.db"
WORKS="data/labor.db"
REPORTS="data/reports.db"
TRAPS="data/traps.db"
# В этой базе считают две таблицы: круги и ответы — `<база>#<таблица>`.
QUESTIONNAIRES="data/questionnaires.db"
ROUNDS="$QUESTIONNAIRES#round"
ANSWERS="$QUESTIONNAIRES#answer"
ACTIVITIES="data/activities.db"
EVENTS="data/events.json"
LOST="docs/guides/restore.md, «Данных не стало»"

fail() {
  echo "❌ $*" >&2
  exit 1
}

# rows(путь[#таблица]) — записи файла данных, у базы — только их номера. Файла
# или его таблицы нет — пусто: час итога называют и до первого отчёта. Не
# список или база не цела — ошибка.
ROWS='import json, os, pathlib, sqlite3, sys
def rows(path):
    path, _, table = path.partition("#")
    if not os.path.exists(path):
        return []
    if not path.endswith(".db"):
        found = json.load(open(path))
        assert isinstance(found, list)
        return found
    db = sqlite3.connect(pathlib.Path(path).absolute().as_uri() + "?mode=ro", uri=True)
    assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
    table = table or {"artifacts.db": "session", "labor.db": "work", "reports.db": "report", "traps.db": "trap", "activities.db": "activity"}[os.path.basename(path)]
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name = ?", (table,)).fetchone():
        return []
    return [{"uuid": uuid} for (uuid,) in db.execute(f"SELECT uuid FROM \"{table}\"")]
'

# «<компаний> <проектов> <сессий> <записей работы> <событий> <задач>
# <отчётов> <ловушек> <кругов> <ответов> <мероприятий>» в каталоге; файла в
# снимке ещё не было — 0.
counts() {
  python3 -c "$ROWS"'print(*(len(rows(os.path.join(sys.argv[1], name))) for name in sys.argv[2:]))' \
    "$1" "$POLIS" "$PROJECTS" "$SESSIONS" "$WORKS" "$EVENTS" "$TASKS" "$REPORTS" "$TRAPS" "$ROUNDS" "$ANSWERS" "$ACTIVITIES" 2>/dev/null
}

# Сколько записей первого каталога нет во втором, в том же порядке.
lost() {
  python3 -c "$ROWS"'
def ids(root, name):
    return {row["uuid"] for row in rows(os.path.join(root, name))}
print(*(len(ids(sys.argv[1], name) - ids(sys.argv[2], name)) for name in sys.argv[3:]))' \
    "$1" "$2" "$POLIS" "$PROJECTS" "$SESSIONS" "$WORKS" "$EVENTS" "$TASKS" "$REPORTS" "$TRAPS" "$ROUNDS" "$ANSWERS" "$ACTIVITIES"
}

# Копию базы делает SQLite и при этом ждёт соседнюю запись. `mode=rw` базу не
# создаёт и не меняет, а прерванную запись, в отличие от `ro`, откатит сам.
copy_db() {
  python3 -c 'import pathlib, sqlite3, sys
source = pathlib.Path(sys.argv[1]).absolute().as_uri() + "?mode=rw"
try:
    sqlite3.connect(source, uri=True).execute("VACUUM INTO ?", (sys.argv[2],))
except sqlite3.Error as error:
    sys.exit(f"{sys.argv[1]}: {error}")' "$1" "$2"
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

verify() {
  local snap="${1%/}" now companies projects sessions works events tasks reports traps rounds answers activities
  # На битом манифесте SDK отвечает «цел».
  python3 -c 'import json, sys
files = json.load(open(sys.argv[1] + "/manifest.json"))["files"]
assert any(f["path"] == sys.argv[2] for f in files)' "$snap" "$POLIS" 2>/dev/null ||
    fail "манифест не читается или без компаний: $snap"
  bc_verify_snapshot "$snap" || fail "снимок повреждён: $snap"
  now="$(counts "$snap")" || fail "данные в снимке не читаются: $snap"
  read -r companies projects sessions works events tasks reports traps rounds answers activities <<<"$now"
  echo "Снимок цел: компаний — $companies, проектов — $projects, задач — $tasks, событий — $events, сессий — $sessions, записей работы — $works, отчётов — $reports, ловушек — $traps, кругов — $rounds, ответов — $answers, мероприятий — $activities"
}

case "${1:-}" in
  --verify)
    verify "${2:?укажи каталог снимка}"
    exit
    ;;
  -*) fail "неизвестная опция: $1" ;;
esac

# Менялись ли данные, решаем сами: SDK следит за одним файлом, а их несколько.
bc_begin --service open-polis --type files --backup-dir db-backups \
  --reason "${1:-manual}" --trigger "${BC_TRIGGER:-service}"
LAST="$(latest)"
SNAP="$(bc_new_snapshot)"
# Недоделанный снимок не остаётся: его приняли бы за настоящий.
trap 'rm -rf "${SNAP:?}"' EXIT
# Сначала то, что ссылается, потом то, на что: событие пишут после самой
# перемены, кусок сессии подтверждают после записи работы, работу и
# отчёт пишут после проекта, задачу и проект заводят после компании. Круг
# помечает задачу открытой, когда она уже есть, — поэтому и он раньше задач.
# Мероприятие заводят у проекта или задачи — и оно раньше их.
if [ -e "$EVENTS" ]; then cp -p "$EVENTS" "$SNAP/data/"; fi
for db in "$SESSIONS" "$WORKS" "$REPORTS" "$TRAPS" "$QUESTIONNAIRES" "$ACTIVITIES"; do
  if [ -e "$db" ]; then copy_db "$db" "$SNAP/$db" || fail "база не скопирована — $LOST"; fi
done
for file in "$TASKS" "$PROJECTS" "$POLIS"; do
  if [ -e "$file" ]; then cp -p "$file" "$SNAP/data/"; fi
done

# Записи не удаляют: нет прежней — потеря, даже если вместо неё завели новую.
# Снимок с потерей вытеснил бы целые. Пропавшая база — потеря и пустая.
for db in "$SESSIONS" "$WORKS" "$REPORTS" "$TRAPS" "$QUESTIONNAIRES" "$ACTIVITIES"; do
  if [ -n "$LAST" ] && [ -e "$LAST/$db" ] && [ ! -e "$SNAP/$db" ]; then
    fail "пропал $db, а в снимке $LAST он есть. $LOST"
  fi
done
NOW="$(counts "$SNAP")" || fail "файл данных не читается — $LOST"
NONE="0 0 0 0 0 0 0 0 0 0 0"
GONE="$NONE"
if [ -n "$LAST" ]; then GONE="$(lost "$LAST" "$SNAP")" || fail "записи без uuid — $LOST"; fi
if [ "$GONE" != "$NONE" ]; then
  read -r companies projects sessions works events tasks reports traps rounds answers activities <<<"$GONE"
  fail "пропали записи снимка $LAST: компаний — $companies, проектов — $projects, задач — $tasks, событий — $events, сессий — $sessions, записей работы — $works, отчётов — $reports, ловушек — $traps, кругов — $rounds, ответов — $answers, мероприятий — $activities. $LOST"
fi

if [ "$NOW" = "$NONE" ]; then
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
