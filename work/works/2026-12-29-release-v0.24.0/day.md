# День выкатки `v0.24.0`

**Назначение:** что делать на сервере и на ноутбуке, по шагам, с откатом у каждого. Состав, данные и проверки — [запись выпуска](./work.md).

«Да» Нурболата здесь одно: выпуск с выкаткой и строкой nginx. Перенос из chronicle — не сегодня, а в [день перехода](../2026-12-29-traps/switch-day.md); до него агенты ищут и пишут в chronicle.

Время выбирают с Нурболатом: школа читает polis вживую. Снимки по расписанию — в 01:00, 05:00, 09:00, 13:00, 17:00 и 21:00 по Уральску: не начинать за 15 минут до них и 15 минут после. На сервере — в `tmux`. `<сервер>` и `<домен>` — в agora, `knowledge/environment/server.md`. До начала слияние в `main` отправлено: `deploy.sh` берёт только коммит из `origin/main`.

## 1. Снимок

```bash
cd /srv/open-polis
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

**Откат:** `bash scripts/backup.sh manual; bash scripts/deploy.sh <записанный PREV>`.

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
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<домен>/traps/find       # 401; 404 — строки нет, 502 — сервис стоит
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<домен>/session-parts    # 401
curl -s -o /dev/null -w '%{http_code}\n' https://<домен>/projects                 # 401; спрашивать без POST, на него 404
curl -s -o /dev/null -w '%{http_code}\n' https://<домен>/health                   # 404
```

**Откат:** убрать эту одну строку тем же `sudoedit`, потом `nginx -t` и перезагрузка. Можно и оставить: прежняя версия ответит на неё `404`. Копия `~/polis-site.before` — только если файл испорчен сразу: позже она стёрла бы чужие правки. Повторяешь шаг — копию не перезаписывай.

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

## 5. Тег

Сразу после пробной записи: `git tag` и push по [гайду](../../../docs/guides/packages.md#выпуск-пакета-open-polis), затем установка по тегу с GitHub.

**Откат:** его нет, отправленный тег не двигается: сломан — следующая версия.

## 6. Файл клиента на ноутбук

Отдача сессий в нём не менялась, агентов он не переключает:

```bash
cp -p ~/.local/share/polis-client/main.ts ~/.local/share/polis-client/main.ts.before
cp ~/dev/gis-expert/polis/runners/client/src/main.ts ~/.local/share/polis-client/main.ts
polis trap find 'String.replace вернул текст без замен, ошибки нет'    # пробная ловушка
systemctl --user start polis-client.service && echo ушло
```

**Откат:** `cp -p ~/.local/share/polis-client/main.ts.before ~/.local/share/polis-client/main.ts`.

В этот же день в agora уходит [одна строка](../2026-12-29-traps/agora.md#в-день-выкатки): наружу открыт и `/traps/`.
