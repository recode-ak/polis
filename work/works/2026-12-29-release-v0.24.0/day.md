# День выкатки `v0.24.0`

**Назначение:** что делать на сервере и на ноутбуке, по шагам, с откатом у каждого. Состав, данные и проверки — [запись выпуска](./work.md).

Три отдельных «да» Нурболата: выпуск с выкаткой и строкой nginx (шаги 1–4), перенос (5–7), переключение агентов (после сверки недели «Труда» 2027-01-01). Агенты всё это время ищут и пишут в chronicle, поэтому между шагами можно остановиться на любой срок.

Школа читает polis вживую: выкатывать ночью. На сервере — в `tmux`, все шаги в одном окне: переменные нужны до конца. `<сервер>` и `<домен>` — в agora, `knowledge/environment/server.md`. До начала слияние в `main` отправлено: `deploy.sh` берёт только коммит из `origin/main`.

## 1. Снимок

```bash
cd /srv/open-polis && BUN=$PWD/.tools/node_modules/.bin/bun
PREV=$(cat .tools/deployed); echo "$PREV"                      # записать сюда же
bash scripts/backup.sh manual                                  # «✅ Снимок»; код 10 — данные те же, что в последнем
SNAP=$(ls -d db-backups/* | tail -1); bash scripts/backup.sh --verify "$SNAP"
```

**Откат:** не нужен, ничего не изменено.

## 2. Выкатка

```bash
bash scripts/deploy.sh <хеш слияния в main>                    # перед ней сам снимет pre-deploy
curl -s http://127.0.0.1:4530/health                           # компаний столько же, сколько было
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:4531/traps/find    # 401: приём отвечает, ключа нет
```

Успех — строка «✅ open-polis», и только она. Не вышло — скрипт сам вернёт прежнюю версию; что значат строки — [гайд](../../../docs/guides/deploy.md).

**Откат:** `bash scripts/backup.sh manual; bash scripts/deploy.sh "$PREV"`.

## 3. Строка nginx

Сервер общий: сначала предупредить координатора проекта server. Команды с `sudo` — Нурболат. В файле сайта polis, рядом с `location = /projects`:

```nginx
    location /traps/ { proxy_pass http://127.0.0.1:4531; }
```

```bash
sudo cp -p /etc/nginx/sites-available/<файл сайта> ~/polis-site.before
sudoedit /etc/nginx/sites-available/<файл сайта>
sudo nginx -t && sudo systemctl reload nginx
```

Проверка — с ноутбука:

```bash
for p in traps/find projects session-parts health; do
  curl -s -o /dev/null -w "$p %{http_code}\n" -X POST "https://<домен>/$p"; done
```

Ждём `401` у первых трёх и `404` у `health`. `traps/find 404` — строки нет или она не в том `server`; `502` — сервис стоит.

**Откат:** `sudo cp -p ~/polis-site.before /etc/nginx/sites-available/<файл сайта> && sudo nginx -t && sudo systemctl reload nginx`. Одну строку можно и оставить: прежняя версия ответит на неё `404`.

## 4. Пробная запись с ноутбука

Запись останется, поэтому она настоящая — ловушка, найденная ревью этой работы:

```bash
T="bun $HOME/dev/gis-expert/polis/runners/client/src/main.ts trap"     # копия на слитом main
$T find 'bun: command not found'                                       # «ничего похожего»: база пуста
$T add 'Bun: замена по регулярке молча пропускает находки в длинном тексте' \
  --symptom 'String.replace вернул длинный текст без замен, ошибки нет' \
  --cause 'вложенные повторы в образце: движок упирается в предел перебора и бросает искать' \
  --fix 'убери вложенные повторы, ограничь их длину; проверь на 10 000 строк с находкой в конце'
$T find 'String.replace вернул текст без замен, ошибки нет'            # тот же номер
```

Вторая проверка — сессии уходят по-прежнему: после ближайшего прохода `journalctl --user -u polis-client.service -n 5` без ошибок.

**Откат:** `$T stale <номер> --why '…'` — из поиска уйдёт.

## 5. Свежая копия chronicle

До неё на ноутбуке `chronicle outbox list` пуст: неотправленные итоги в копию не попадут. На сервере:

```bash
(cd /srv/chronicle && bash scripts/backup.sh manual)
C=$(ls -d /srv/chronicle/db-backups/*/data/chronicle.db | tail -1); ls -l "$C"      # время — сейчас
$BUN -e "console.log(new (require('bun:sqlite').Database)(process.argv[1], { readonly: true }).query(\"SELECT count(*) n FROM knowledge_entries WHERE status = 'active' AND kind = 'trap'\").get().n)" "$C"
```

Число — сколько ловушек ждать; 2026-12-29 их было 467.

**Откат:** не нужен, chronicle только прочитан.

## 6. Перенос

Сначала копия polis, восстановленная отдельно и прочитанная кодом сервиса:

```bash
bash scripts/backup.sh manual; SNAP=$(ls -d db-backups/* | tail -1); echo "$SNAP"   # «ловушек — 1»
P=~/polis-probe; mkdir "$P" && cp -a "$SNAP/data" "$P/data" && ln -s "$PWD"/{backend,platform,node_modules} "$P/"
source <(sed -n '/^readable() {/,/^}/p' scripts/deploy.sh); (cd "$P" && readable && echo прочёл)
rm "$P"/{backend,platform,node_modules} && rm -r "$P"          # в ней данные людей
```

«Прочёл» — переносить. Сервис останавливать не нужно:

```bash
U=$(sed -n 's/^INTAKE_KEYS=[^:]*:\([^,]*\).*/\1/p' .env)       # чей первый ключ, на того и запишется; это Нурболат
$BUN backend/traps/src/from-chronicle.ts "$C" data "$U" < /dev/null
```

`traps` — число из шага 5; `facts` — номера фактов, 2026-12-29 их было 13; `skipped` — 0; `cut` — пусто. Назван номер в `cut` — очистка что-то вырезала из его слов: посмотреть `$T show <номер>`, вырезано лишнее — `$T edit`.

**Откат** обычно не нужен: агенты здесь ещё не ищут, а повтор безвреден. Нужен полный — вернуть базу из снимка, а снимки новее него отложить, иначе выкатка сочтёт перенесённое потерянным:

```bash
pm2 stop open-polis; D=$(date +%F-%H%M); mkdir "data.$D" "db-backups.$D"
mv data/traps.db* "data.$D/"; cp -p "$SNAP/data/traps.db" data/
for s in db-backups/*; do [[ "$s" > "$SNAP" ]] && mv "$s" "db-backups.$D/"; done
bash scripts/deploy.sh "$(cat .tools/deployed)"
```

## 7. Сверка

```bash
$BUN backend/traps/src/from-chronicle.ts "$C" data "$U" < /dev/null    # traps 0, facts [], skipped — всё, differs []
bash scripts/backup.sh manual                                          # «ловушек» — перенесённые и одна пробная
```

С ноутбука — настоящие ошибки; ждём названные номера:

| Команда | Среди ответов |
|---|---|
| `$T find 'bash: line 1: bun: command not found'` | `R-deploy-ssh-path-bun-not-found` |
| `$T find 'error: lockfile had changes, but lockfile is frozen'` | `K-20261112-wkv8`, первой |

**Откат:** как в шаге 6.

## 8. Тег

Сервис устоял — `git tag` и push по [гайду](../../../docs/guides/packages.md#выпуск-пакета-open-polis), установка по тегу с GitHub. Отправленный тег не двигается: сломан — следующая версия.

После шага 4 — [файл клиента на ноутбук и строка в agora](./work.md#что-на-ноутбук).
