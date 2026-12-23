# Команды и гейт

**Назначение:** какой командой что проверяется в проекте, как подготовить свежую копию репозитория и поднять пакет платформы.

| Команда | Что делает |
|---|---|
| `bun run check` | гейт любой правки: шаги ниже параллельно и до конца |
| `bun run docs:check` | проверка документов |
| `bun run docs:gen` | пересборка состояния из графа — после правки манифестов; в гейте — `docs:gen:check` |
| `bun run lock:check` | `bun.lock` сходится с `package.json` |
| `bun run lint`, `bun run format` | biome: проверка; автофикс |
| `bun run tslint` | типы |
| `bun run arch:check` | правила раскладки и зависимостей, учёт долга; `--strict` — заглушки `TODO` в манифестах тоже нарушения |
| `bun run test` | тесты |
| `bun run graph` | граф приложения в `.dmg/graph.json` |
| `bunx dmg-core gen` | заготовки модуля, операции, события |
| `bunx dmg-core mutate` | ловят ли тесты изменённые строки — перед сдачей фазы; тест берёт, если тот импортирует файл сам или через один модуль, дальше — назови его: `--tests <тест>`. «Выживших нет» — только о заменах команды: остальное ломай руками на копии, список — `hand-mutations.md` работы |
| `bunx dmg-core launch --check` | готов ли проект и описан ли продукт |

Проверок сверх гейта нет.

## Попробовать у себя

Данные — каталог `APP_DATA_DIR`; пробуй на временном, а не на `data/`. Людей пока заводят руками — файл `users.user.json` в этом каталоге; день создания — миллисекунды. Файл читается целиком: одна неверная запись (uuid, пустое имя) останавливает все операции, которые называют людей, — и чтение компаний тоже:

```json
[{ "uuid": "5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6", "name": "Нурболат", "createdAt": 0 }]
```

```bash
export APP_DATA_DIR=$(mktemp -d)   # сюда же — users.user.json
P="bun runners/cli/src/main.ts"; U=5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6
$P call polis.registerPolis --user $U --input '{"name":"u7-dev"}'   # ответ — polisId
$P call polis.setVoicePath --user $U --input '{"polisId":"<polisId>","text":"Сдать стадию."}'
$P call polis.listPolises
$P call polis.getPolis --input '{"name":"u7-dev"}'
$P call polis.getPolisHistory --input '{"polisId":"<polisId>"}'
```

Люди и голос: второй человек — ещё одна запись в `users.user.json`, `V` — его uuid. Голос снимает `revokeVoice`, исключает `excludeMember` — вход тот же, что у `grantVoice`; выходит человек сам, от своего имени:

```bash
$P call polis.acceptMember --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"voice\":false,\"basis\":\"ведёт стадию 2\"}"
$P call polis.grantVoice --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"basis\":\"стадия 2 принята\"}"
$P call polis.leavePolis --user $V --input '{"polisId":"<polisId>"}'
$P call polis.getPolisHistory --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\"}"
```

Исправления: имя и описание меняет руководитель, основание — автор записи; `record` — номер записи из истории. Прежние имя, описание и основание остаются в истории:

```bash
$P call polis.renamePolis --user $U --input '{"polisId":"<polisId>","name":"u7"}'
$P call polis.describePolis --user $U --input '{"polisId":"<polisId>","description":"Живём как полис"}'
$P call polis.correctBasis --user $U --input '{"polisId":"<polisId>","record":3,"basis":"ведёт стадию 2 и дизайн"}'
```

Проекты: ведёт любой член компании — `managerId`; заказчика и срока может не быть. Стадию называют номером из ответа `addStage`, запись истории — её `no`. Как приняли, говорит руководитель, `basis`: `customer` — со слов заказчика, `own` — проверили сами:

```bash
$P call projects.createProject --user $U --input "{\"polisId\":\"<polisId>\",\"name\":\"open-polis\",\"result\":\"Компания живёт по принципам полиса\",\"managerId\":\"$U\",\"customer\":\"частная клиника\",\"due\":\"2027-06-01\"}"   # ответ — projectId
$P call projects.addStage --user $U --input '{"projectId":"<projectId>","name":"Замысел","result":"Описано, что строим","check":"Прочитать описание"}'
$P call projects.startStage --user $U --input '{"projectId":"<projectId>","stage":1}'
$P call projects.submitStage --user $U --input '{"projectId":"<projectId>","stage":1,"ready":"Описание готово","where":"docs/index.md"}'
$P call projects.acceptStage --user $U --input '{"projectId":"<projectId>","stage":1,"basis":"customer","words":"посмотрела, всё понятно"}'
$P call projects.getProject --input '{"projectId":"<projectId>"}'
$P call projects.listProjects --input '{"polisId":"<polisId>"}'
$P call projects.getProjectHistory --input '{"projectId":"<projectId>"}'
```

Ответы — JSON: человеку их показывает клиент API. Операции и их вход — [состояние](../state/index.md).

## Свежая копия

`bun install`, затем `bun run check`.

## Подъём пакета платформы

1. `CHANGELOG.md` пакета — от новой версии до своей; у «Ломает» — «Что сломано» и «Подъём» решения (`bunx dmg-core docs show D-<n>`).
2. Новый тег — в корневом `package.json`: зависимость и `overrides`.
3. `bun install`, `bun run docs:gen`, `bun run check`; `package.json` и `bun.lock` — одним коммитом.

В `package.json` пакетов (`platform/*`, `backend/*`, `runners/*`) стоит диапазон `^0.28.0`, а версию для всех задаёт `overrides` корня: при подъёме их не трогают. `gen module` пишет в новый пакет адрес из корня вместе с тегом — замени его на диапазон, как у соседей.
