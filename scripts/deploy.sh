#!/usr/bin/env bash
# Выкатка сервиса: снимок → код → зависимости → перезапуск → проверка.
# Не вышло — возвращается последняя версия, которая работала. Запускается в
# каталоге сервиса, только с «да» владельца.
#
#   bash scripts/deploy.sh <хеш коммита main>
#
# Тег и ветка не годятся: в теге только состав пакета, а локальный main после
# клонирования не двигается.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PATH="${HOME}/.bun/bin:${PATH}"
BUN="$PWD/.tools/node_modules/.bin/bun"
PORT=4530
# Хеш последней версии, которая поднялась: на неё и возвращаемся.
DEPLOYED=".tools/deployed"

fail() {
  echo "❌ $*" >&2
  exit 1
}

checkout() {
  local commit="$1" previous
  [[ "$commit" =~ ^[0-9a-f]{7,40}$ ]] || fail "нужен хеш коммита main: «$commit»"
  command -v pm2 >/dev/null || fail "pm2 не найден в PATH — выкатка не начата, сервис не тронут"
  # Известный коммит ставится и без GitHub: возврат не должен от него зависеть.
  git merge-base --is-ancestor "$commit" origin/main 2>/dev/null || git fetch origin main ||
    fail "GitHub не ответил, а коммита здесь нет: $commit — выкатка не начата, сервис не тронут"
  git merge-base --is-ancestor "$commit" origin/main || fail "коммит не из main: $commit"
  # Он же сверяет, все ли данные на месте; 10 — снимать нечего.
  bash scripts/backup.sh pre-deploy || [ $? = 10 ] || fail "снимка нет — выкатка не начата, сервис не тронут"
  previous="$(cat "$DEPLOYED" 2>/dev/null || true)"
  git checkout --detach "$commit"
  # Дальше — шаги новой версии, а не той, с которой начали.
  exec bash scripts/deploy.sh --install "$previous"
}

# Свой Bun в каталоге сервиса, версия — .bun-version: обновление общего Bun
# сервис не задевает. Bun старше 1.4 не ставит dmg-core: ищет его в npm.
dependencies() {
  local version
  version="$(cat .bun-version)"
  if [ "$("$BUN" --version 2>/dev/null)" != "$version" ]; then
    mkdir -p .tools
    echo '{"private":true}' > .tools/package.json
    (cd .tools && bun add "bun@${version}")
  fi
  # Без --production: dmg-core стоит в devDependencies.
  "$BUN" install --frozen-lockfile
}

# Прежний код не читает новых видов записей. О проектах, событиях и базах
# /health не скажет. Опечатку в строке события сервис заметил бы, лишь когда
# спросят её объект. Базы — по записи: за год их в память не взять.
readable() {
  "$BUN" -e '
import { EventFile } from "./backend/app/src/index.ts";
import { SessionSqliteRepo } from "./backend/artifacts/src/index.ts";
import { WorkSqliteRepo } from "./backend/labor/src/index.ts";
import { PolisJsonRepo } from "./backend/polis/src/index.ts";
import { ProjectJsonRepo } from "./backend/projects/src/index.ts";
import { HistoryAr } from "./platform/domain/src/history/index.ts";
const objects = [
  ...(await new PolisJsonRepo("data/polis.polis.json").findAll()),
  ...(await new ProjectJsonRepo("data/projects.project.json").findAll()),
];
const events = new EventFile("data/events.json");
for (const { uuid } of objects) {
  try {
    const [first, ...rest] = await events.of(uuid);
    if (!first) throw new Error("ни одной записи");
    HistoryAr.restore(uuid, [first, ...rest]);
  } catch (error) {
    throw new Error(`events.json, объект ${uuid}: ${error.message}`);
  }
}
await new SessionSqliteRepo("data/artifacts.db").checkRecords();
await new WorkSqliteRepo("data/labor.db").checkRecords();'
}

# Не «кто-то ответил на порту», а «порт держит наш процесс, и компании — из
# нашего файла».
healthy() {
  local pid companies
  pid="$(pm2 pid open-polis | tail -1)"
  ss -ltnpH "sport = :$PORT" | grep -q "pid=${pid:-нет}," || return 1
  companies="$(python3 -c 'import json, os
path = "data/polis.polis.json"
print(len(json.load(open(path))) if os.path.exists(path) else 0)')"
  [ "$(curl -sf --max-time 2 "http://127.0.0.1:$PORT/health")" = "компаний — $companies" ]
}

# pm2 save запоминает список как есть: сосед, что сейчас остановлен или выпал
# из списка, после перезагрузки сервера не поднялся бы.
save_processes() {
  local absent
  absent="$(pm2 jlist 2>/dev/null | python3 -c '
import json, os, sys
apps = json.loads(sys.stdin.read().strip().split("\n")[-1])
online = {a["name"] for a in apps if a["pm2_env"]["status"] == "online"}
known = {a["name"] for a in apps}
if os.path.exists(sys.argv[1]):
    known |= {a["name"] for a in json.load(open(sys.argv[1]))}
print(", ".join(sorted(known - online)))
' "${PM2_HOME:-$HOME/.pm2}/dump.pm2")"
  if [ -z "$absent" ]; then
    pm2 save >/dev/null
  else
    echo "⚠️  pm2 save не сделан, не работают: $absent. Сделай сам, когда все нужные работают"
  fi
}

# Возврат — установка прежней версии её же шагами; своей прежней у неё нет.
give_back() {
  local previous="$1" reason="$2"
  if [ -z "$previous" ] || [ "$previous" = "$(git rev-parse HEAD)" ]; then
    fail "$reason. Устрани причину и повтори: bash scripts/deploy.sh $(git rev-parse HEAD)"
  fi
  echo "❌ $reason — возвращаю $previous" >&2
  git checkout --detach "$previous"
  bash scripts/deploy.sh --install || fail "$reason, и прежняя версия не встала — причина выше. Сам сервис не перезапускай"
  fail "$reason. Выкатка отменена, работает прежняя версия: $previous"
}

install() {
  local previous="$1"
  # Отдельным процессом: внутри `||` bash не остановился бы на первой ошибке.
  bash scripts/deploy.sh --dependencies || give_back "$previous" "зависимости не встали"
  readable || give_back "$previous" "эта версия не читает данные: она старее их или файл испорчен (docs/guides/deploy.md, «Данных не стало»; назван объект events.json — там же, «Испорчен events.json»; номер сессии или записи работы — sessions.md, «Разбор»)"
  mkdir -p data
  pm2 startOrRestart pm2.config.cjs --update-env >/dev/null || give_back "$previous" "pm2 не запустил сервис"
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    sleep 1
    if healthy; then
      git rev-parse HEAD > "$DEPLOYED"
      save_processes
      echo "✅ open-polis: $(git log --oneline -1)"
      return
    fi
  done
  pm2 logs open-polis --lines 10 --nostream >&2 || true
  give_back "$previous" "сервис не поднялся или порт $PORT держит не он (ss -ltnp)"
}

case "${1:-}" in
  --install) install "${2:-}" ;;
  --dependencies) dependencies ;;
  *) checkout "${1:-}" ;;
esac
