# День выкатки `v0.25.0`

**Назначение:** шаги на сервере и ноутбуке с откатом у каждого. Состав и проверки — [запись выпуска](./work.md).

Прошёл 2026-12-30, 02:34–02:41 по Уральску, откат не понадобился. Час выбирали дальше 15 минут от снимков (01:00, 05:00, 09:00, 13:00, 17:00, 21:00). На сервере — в `tmux`; `<сервер>` и `<домен>` — в agora, `knowledge/environment/server.md`. Коммит выпуска уже в `origin/main`.

## 1. Счёт стадий и первый итог дня

Только чтение. [Счёт](../2026-12-29-nested-goals/step-2.md#когда-убрать-стадии) — ноль, иначе стоп. Тут же посмотреть, собрался ли первый итог дня.

## 2. Снимок

```bash
cd /srv/open-polis
PREV=$(cat .tools/deployed); echo "$PREV"                      # записать сюда же
bash scripts/backup.sh manual                                  # «✅ Снимок»; код 10 — данные те же, что в последнем
SNAP=$(ls -d db-backups/* | tail -1); bash scripts/backup.sh --verify "$SNAP"
```

## 3. Выкатка

Счёт стадий повторить прямо перед ней.

```bash
bash scripts/deploy.sh <хеш коммита выпуска в main>
curl -s http://127.0.0.1:4530/health                           # компаний столько же, сколько было
```

Успех — строка «✅ open-polis», и только она; не вышло — скрипт сам вернёт прежнюю версию. Потом счёт стадий ещё раз: между счётом и перезапуском их могли завести.

**Откат:** `bash scripts/backup.sh manual; bash scripts/deploy.sh <записанный PREV>`.

## 4. Проверка

- снаружи: `/projects` — `401`, `/health` — `404`;
- `getProjectWork` с `nested: true` по живой внешней цели отвечает;
- школа и бот u7-dev читают polis: спросить их координаторов;
- `journalctl --user -u polis-client.service -n 5` на ноутбуке — сессии уходят.

## 5. Тег

`git tag` и push по [гайду](../../../docs/guides/packages.md#выпуск-пакета-open-polis), установка по тегу с GitHub, сообщение соседям.

**Откат:** его нет, отправленный тег не двигается: сломан — следующая версия.

## 6. Файл клиента на ноутбук

```bash
cp -p ~/.local/share/polis-client/main.ts ~/.local/share/polis-client/main.ts.before
cp ~/dev/gis-expert/polis/runners/client/src/main.ts ~/.local/share/polis-client/main.ts
systemctl --user start polis-client.service && echo ушло
```

**Откат:** вернуть `main.ts.before` на место.
