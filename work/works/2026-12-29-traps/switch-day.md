# День перехода: агенты ищут ловушки в polis

**Назначение:** перенести ловушки из chronicle и в тот же день перевести на них агентов — по шагам, с откатом у каждого. Почему одним днём — [«Переключение без перерыва»](./spec.md#переключение-без-перерыва).

**Когда:** после сверки недели «Труда» 2027-01-01: она сравнивает его с итогами chronicle, до неё они нужны. `v0.24.0` к этому дню [на сервере](../2026-12-29-release-v0.24.0/day.md), её файл клиента — на ноутбуке.

«Да» Нурболата одно, на переход вместе с переносом. Выключение chronicle — [отдельно](../../../docs/roadmap/chronicle-off.md#порядок-выключения), со своим «да». Снимки по расписанию — в 01:00, 05:00, 09:00, 13:00, 17:00 и 21:00 по Уральску: не начинать за 15 минут до них и 15 минут после. Шаги 1–4 на сервере — в `tmux`, в одном окне: переменные нужны до конца.

## 1. Снимок

Копия polis, восстановленная отдельно и прочитанная кодом сервиса:

```bash
cd /srv/open-polis && BUN=$PWD/.tools/node_modules/.bin/bun
bash scripts/backup.sh manual                                  # «ловушек — …»: пробная и что записали с выкатки
SNAP=$(ls -d db-backups/* | tail -1); echo "$SNAP"             # имя записать сюда: ____
P=~/polis-probe; mkdir "$P" && cp -a "$SNAP/data" "$P/data" && ln -s "$PWD"/{backend,platform,node_modules} "$P/"
source <(sed -n '/^readable() {/,/^}/p' scripts/deploy.sh); (cd "$P" && readable && echo прочёл)
rm "$P"/{backend,platform,node_modules} && rm -r "$P"          # в ней данные людей
```

«Прочёл» — можно переносить. **Откат:** не нужен, ничего не изменено.

## 2. Свежая копия chronicle

До неё на ноутбуке `chronicle outbox list` пуст: неотправленные итоги в копию не попадут. На сервере:

```bash
(cd /srv/chronicle && bash scripts/backup.sh manual --force)   # без --force снимок могут пропустить
C=$(ls -d /srv/chronicle/db-backups/*/data/chronicle.db | tail -1); ls -l "$C"      # время файла — сейчас, иначе это прежний снимок
$BUN -e "console.log(new (require('bun:sqlite').Database)(process.argv[1], { readonly: true }).query(\"SELECT count(*) n FROM knowledge_entries WHERE status = 'active' AND kind = 'trap'\").get().n)" "$C"
```

Число — сколько ловушек ждать; 2026-12-29 их было 467.

**Откат:** не нужен, chronicle только прочитан.

## 3. Перенос

Сервис останавливать не нужно:

```bash
U=$(sed -n 's/^INTAKE_KEYS=[^:]*:\([^,]*\).*/\1/p' .env)       # чей первый ключ, на того и запишется; это Нурболат
$BUN backend/traps/src/from-chronicle.ts "$C" data "$U" < /dev/null
```

`traps` — число из шага 2; `facts` — номера фактов, 2026-12-29 их было 13; `skipped` — 0; `cut` — пусто. Назван номер в `cut` — очистка что-то вырезала из его слов: посмотреть `polis trap show <номер>`, вырезано лишнее — `polis trap edit`.

**Откат** обычно не нужен: агенты здесь ещё не ищут, а повтор безвреден. Нужен полный — вернуть базу из снимка шага 1, а снимки новее отложить, иначе выкатка сочтёт перенесённое потерянным. **После шага 5 этот откат не делать:** он уберёт и ловушки, которые агенты успели записать.

```bash
cd /srv/open-polis; SNAP=<записанный снимок>
(
  set -eu; [ -e "$SNAP/data/traps.db" ]     # нет — выйдет, ничего не тронув
  pm2 stop open-polis; D=$(date +%F-%H%M); mkdir "data.$D" "db-backups.$D"
  mv data/traps.db* "data.$D/"; cp -p "$SNAP/data/traps.db" data/
  for s in db-backups/*; do [[ "$s" > "$SNAP" ]] && mv "$s" "db-backups.$D/"; done
  bash scripts/deploy.sh "$(cat .tools/deployed)"
)
```

## 4. Сверка

```bash
$BUN backend/traps/src/from-chronicle.ts "$C" data "$U" < /dev/null    # traps 0, facts [], skipped — всё, differs []
bash scripts/backup.sh manual                                          # «ловушек» — те, что были в шаге 1, и перенесённые
```

С ноутбука — настоящие ошибки; ждём названные номера:

| Команда | Среди ответов |
|---|---|
| `polis trap find 'bash: line 1: bun: command not found'` | `R-deploy-ssh-path-bun-not-found` |
| `polis trap find 'error: lockfile had changes, but lockfile is frozen'` | `K-20261112-wkv8`, первой |

**Не сошлось** — агентов не переводить; **откат** — как в шаге 3.

## 5. Ноутбук

1. Файл клиента стоит с [выкатки](../2026-12-29-release-v0.24.0/day.md#6-файл-клиента-на-ноутбук). Проверка: `polis trap find 'command not found'` отвечает ловушками, а не `polis ответил 404`.
2. `~/.claude/settings.json`: в `PostToolUseFailure` вместо `chronicle hint --hook` — `polis trap hint`, рядом оба не держать: подсказка придёт дважды. Хук `SessionEnd` с `chronicle finish` убрать.
3. Навык: ссылка `~/.claude/skills/recall` — на `runners/client/skills/recall` основной копии polis.
4. pi: пакет chronicle из `~/.pi/agent/settings.json` убрать, в нём итоги и прежний навык; `~/.pi/agent/skills/recall` — такая же ссылка.
5. `~/.claude/statusline.sh`, строка 25: вывод `chronicle statusline` убрать, состояния итогов больше нет.

**Откат:** вернуть прежние хуки, навык, пакет pi и строку состояния — chronicle ещё работает.

## 6. Запрос в agora

Тексты — [`agora.md`](./agora.md), правит Asema. Осели в chronicle новые ловушки, пока шли шаги 2–6, — повторить 2, 3 и 4: перенос допишет только новые.

**Откат:** вернуть прежние тексты таким же запросом.

## Проверено заранее

На ноутбуке, выдуманный каталог, сервис и клиент из ветки, копия chronicle от 2026-12-29:

- **перенос** рядом с работающим сервисом — 467 ловушек и 13 фактов; повтор — 0, пропущено 480, `differs` пуст; обе ошибки шага 4 нашли названное;
- **копия шага 1** прочитана; с нарочно испорченной строкой ловушки — отказ, код 1;
- **откат шага 3** — блок проверило [ревью](./reviews/recheck.md), с пустой и верной `SNAP`, на поддельном `pm2`.

**Не проверено:** сам сервер и права на чтение снимков chronicle; перенос на живых данных — копия к тому дню вырастет; подсказка в живой сессии Claude Code и навык у pi.
