# Приём и разбор сессий

**Назначение:** как подать сессию агента, как принятое становится записями работы, как прогнать разбор руками и что значит, когда записи нет. Каталог данных, люди, `$P` и `$U` — [команды](./commands.md#попробовать-у-себя), настройки `MODEL_*` — [сервис](./commands.md#сервис).

## Приём

Сессия агента: чьи репозитории на машине — `repos`, у проекта они должны быть подключены (`projects.connectRepo`). Вход идёт файлом: аргументом проходит до 128 КБ. Сейчас принимаются сессии Claude Code:

```bash
$P call projects.connectRepo --user $U --input '{"projectId":"<projectId>","repo":"github.com/recode-ak/polis"}'
S=~/.claude/projects/<каталог>/<сессия>.jsonl
send() { PART=$(mktemp); tail -c +$(($1 + 1)) $S | jq -Rs --argjson from $1 --arg s "$(basename $S .jsonl)" --arg dir "$PWD" '{agent:"claude-code", session:$s, file:($s+".jsonl"), from:$from, text:., repos:[{dir:$dir, repo:"github.com/recode-ak/polis"}]}' > $PART
  $P call artifacts.acceptSessionPart --user $U --input-file $PART; rm $PART; }   # в PART — вся сессия, с выводом и секретами
send 0        # первая подача, с начала файла: в ответе next
send <next>   # вторая, через 15 минут или с новыми строками
```

В ответе — сколько ходов взято каждому проекту, что отброшено и вырезано. Последний ход ждёт: его закроет вторая подача — следующей репликой, а без новых строк — не раньше чем через 15 минут после первой. С другого байта — отказ `SESSION_WRONG_FROM`, верный `next` в нём. Записанное — в `artifacts.db`, состояние там сжато; операции, которая отдаёт сырьё, нет.

## Разбор

Сервис с моделью раз в минуту разбирает затихшее, а раз в пять минут записывает разобранное в «Труд». То же по разу — командой, с тем же `APP_DATA_DIR`:

```bash
export MODEL_URL=https://api.example.com/v1 MODEL_NAME=<имя> MODEL_KEY=<ключ>
$P jobs   # {"parseQuietSessions":{"ok":true,"value":{"processed":2,"failed":0}},"recordWork":{…}}
$P call labor.listWork --input '{"projectId":"<projectId>"}'   # записи проекта, новые сверху
```

- **Работы ещё нет в списке** — сессия затихает 15 минут, а пока не принят её последний ход — 30.
- **Модель не ответила или ответила не так** — строка `[warn] parseQuietSessions` с причиной: «код 401», «нет ответа», «не по схеме: phrase». Повтор — через минуту, две, четыре, до часа; `jobs` раньше срока не спросит.
- **`failed`** — шаги, которые сорвались: их повторит следующий проход, вторая запись не появится.
- **Коды выхода `jobs`:** 0 — задания прошли, 2 — задание сорвалось целиком, 3 — модель не названа.
- **Одна сессия не читается — разбор стоит у всех.** В логе каждую минуту `[error] parseQuietSessions` и «Сессия <номер> — не прочесть: …», запись в «Труд» может падать так же. «не по схеме» после обновления — данные целы: верни прежнюю версию. «запись повреждена» или ждать нельзя — убери строку из выборок, в базе она останется (на живых данных — только с «да» Нурболата):

```bash
bun -e 'const db = new (require("bun:sqlite").Database)(process.env.APP_DATA_DIR + "/artifacts.db"), id = "<номер>";
console.log(db.query("SELECT parse_at, unrecorded FROM session WHERE uuid = ?").get(id));   // прежние значения: ими строка возвращается
db.run("UPDATE session SET parse_at = NULL, unrecorded = 0 WHERE uuid = ?", [id])'
```
