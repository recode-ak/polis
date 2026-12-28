# Команды и гейт

**Назначение:** какой командой что проверяется в проекте, как попробовать команду и сервис, подготовить свежую копию репозитория. Поднять чужой пакет и выпустить свой — [выпуск и подъём пакетов](./packages.md).

| Команда | Что делает |
|---|---|
| `bun run check` | гейт любой правки: шаги ниже параллельно и до конца; проверок сверх него нет. В свежей копии репозитория сначала `bun install` |
| `bun run docs:check` | проверка документов; перед коммитом — через `&&`, без «;» и `\| tail`: они теряют код выхода, и красное уходит в ветку |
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

## Попробовать у себя

Данные — каталог `APP_DATA_DIR`; пробуй на временном, а не на `data/`. Людей клади туда же — [ниже](#люди): без них можно только читать гостем.

```bash
export APP_DATA_DIR=$(mktemp -d)   # сюда же — users.json
P="bun runners/cli/src/main.ts"; U=5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6
$P call polis.registerPolis --user $U --input "{\"name\":\"u7-dev\",\"leaderId\":\"$U\",\"basis\":\"делаем приложения\"}"   # ответ — polisId
$P call polis.foundPolis --user $U --input "{\"parentId\":\"<polisId>\",\"kind\":\"project\",\"name\":\"Школа\",\"leaderId\":\"$U\",\"basis\":\"учим людей\"}"   # внутри; department — в компании или department, company — только в компании
$P call polis.setOwnerApp --user $U --input '{"polisId":"<polisId>","ownerApp":"u7-dev","basis":"ведём там"}'   # имена — apps.listApps
$P call polis.listPolises
$P call polis.getPolis --input '{"name":"u7-dev"}'   # с людьми вложенных компаний — "nested":true
$P call history.getHistory --input '{"objectId":"<polisId>"}'   # и компании, и проекта, и задачи
```

Хозяин, `ownerApp`, назван — менять полис может только это приложение; команде можно всегда. Без него не назвать день события, `happened`: `POLIS_OWNER_APP_ABSENT` ([когда он нужен](./connect-past.md)). Люди и голос: второй человек — ещё одна запись в `users.json`, `V` — его uuid. Голос снимает `revokeVoice`, исключает `excludeMember` — вход тот же, что у `grantVoice`:

```bash
$P call polis.acceptMember --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"voice\":false,\"basis\":\"ведёт стадию 2\"}"
$P call polis.grantVoice --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"basis\":\"стадия 2 принята\"}"
```

Руководителя и организаторов, `organizerIds`, называют при заведении: заводящий сам собой в полис не входит. Организаторы ведут компанию наравне с руководителем, его и меняют — на другого из них; голос у них всегда: снять — сначала `removeOrganizer`. Причина смены — текст в несколько строк. Выходит из компании человек сам, от своего имени; руководитель — сначала передав руководство. Участник — не член: вступает сам, пока набор открыт, или его добавляет организатор, `addParticipant`; уходит сам, `leaveParticipation`. Организатор полиса уровнем выше входит организатором сам, `enterPolis`, с причиной, `basis`:

```bash
$P call polis.addOrganizer --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"basis\":\"ведёт проекты\"}"
$P call polis.changeLeader --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"basis\":\"Решили на собрании.\\nПротокол — example.org/24\"}"
$P call polis.changeLeader --user $V --input "{\"polisId\":\"<polisId>\",\"personId\":\"$U\",\"basis\":\"Вернулся\"}"
$P call polis.removeOrganizer --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"basis\":\"уезжает\"}"
$P call polis.leavePolis --user $V --input '{"polisId":"<polisId>"}'
$P call polis.addParticipant --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"happened\":{\"day\":\"2025-05-14\",\"imported\":true}}"   # перенести прошлое: нужен хозяин
$P call polis.endParticipation --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"happened\":{\"day\":\"2025-08-30\",\"imported\":true}}"
$P call polis.openEnrollment --user $U --input '{"polisId":"<polisId>"}'
$P call polis.joinPolis --user $V --input '{"polisId":"<polisId>"}'   # ответ — periodId
$P call polis.endParticipation --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"basis\":\"занятия кончились\"}"
$P call polis.setOutcome --user $U --input "{\"polisId\":\"<polisId>\",\"personId\":\"$V\",\"outcome\":\"Прошёл курс\"}"
$P call polis.getParticipants --input '{"polisId":"<polisId>"}'
$P call polis.listPersonParticipations --input '{"personId":"<uuid>"}'
$P call history.getHistory --input "{\"objectId\":\"<polisId>\",\"personId\":\"$V\"}"
```

Исправления: имя, описание и путь к голосу, `setVoicePath`, меняет организатор, основание — автор записи; `record` — номер записи из истории. Прежние имя, описание и основание остаются в истории:

```bash
$P call polis.renamePolis --user $U --input '{"polisId":"<polisId>","name":"u7"}'
$P call polis.describePolis --user $U --input '{"polisId":"<polisId>","description":"Живём как полис"}'
$P call polis.correctBasis --user $U --input '{"polisId":"<polisId>","record":3,"basis":"ведёт стадию 2 и дизайн"}'
```

Проекты: руководит любой член компании — `managerId`; имя, результат, заказчика и срок своего проекта меняет и он, `changeProject`; заказчика и срока может не быть. Другому полису цель передаёт организатор обоих, руководитель её там уже член. Проект со своим полисом — `ownPolisId` вместо `managerId`: id полиса вида `project` из `foundPolis`, прямо внутри того же `polisId`; руководят им уже оттуда. Выросла цель — `giveOwnPolis` с `ownPolisId` и `reason`: то же дело, руководят им уже из нового полиса. Свой id новому делу и полису — `projectId`, `polisId`, повтор ответит «уже есть». Стадию называют номером из ответа `addStage`, запись истории — её `no`. Как приняли или вернули, говорит организатор управляющего полиса, `basis`: `customer` — со слов заказчика, чьих — `saidBy`; `own` — проверили сами. Назван принимающий, `assignAcceptor`, — решает только он, с `own`; снять — `null`. Закрывают дело `completeProject`, без стадий — с `words`, что приняли, `stopProject` и `cancelProject` — с `reason`; у проекта закрывается и его полис, если внутри всё закрыто, а члены переходят в родителя — `moved`. Проект стал постоянным или вырос в юрлицо — `projects.changePolisKind` с `polisId`, `kind` (`department`, `company`) и `basis`: полис и люди те же, дело закрывается; нужен организатор полиса и родителя. Подразделение взялось за одно дело с концом — `kind: project` и ещё `result`: у родителя новое дело. Из компании обратно нельзя:

```bash
$P call projects.createProject --user $U --input "{\"polisId\":\"<polisId>\",\"name\":\"open-polis\",\"result\":\"Компания живёт по принципам полиса\",\"managerId\":\"$U\",\"customer\":\"частная клиника\",\"due\":\"2027-06-01\"}"   # ответ — projectId
$P call projects.addStage --user $U --input '{"projectId":"<projectId>","name":"Замысел","result":"Описано, что строим","check":"Прочитать описание"}'
$P call projects.startStage --user $U --input '{"projectId":"<projectId>","stage":1}'
$P call projects.submitStage --user $U --input '{"projectId":"<projectId>","stage":1,"ready":"Описание готово","where":"docs/index.md"}'
$P call projects.acceptStage --user $U --input '{"projectId":"<projectId>","stage":1,"basis":"customer","saidBy":"Гульнара","words":"посмотрела, всё понятно"}'
$P call projects.assignAcceptor --user $U --input "{\"projectId\":\"<projectId>\",\"acceptorId\":\"$U\",\"reason\":\"дальше смотрит один\"}"   # организатор или участник
$P call projects.getProject --input '{"projectId":"<projectId>"}'
$P call projects.createTask --user $U --input "{\"polisId\":\"<polisId>\",\"text\":\"Отогнать авто\",\"assigneeId\":\"$U\"}"   # в «Текущие», в цель — goalId; ответ — taskId
$P call projects.getCurrent --input '{"polisId":"<polisId>"}'
$P call projects.listAuthoredTasks --input "{\"personId\":\"$U\"}"   # «я поручил», и закрытые
$P call projects.listAppTasks --input '{"app":"u7-dev"}'   # открытые задачи приложения; вид — "kind"
$P call projects.transferProject --user $U --input '{"projectId":"<projectId>","polisId":"<id нового>","reason":"Делает его уже школа"}'
$P call projects.listProjects --input '{"polisId":"<polisId>"}'
$P call history.getHistory --input '{"objectId":"<projectId>"}'
```

Цель раскладывают на вложенные: у каждой свой срок, руководитель и приёмка, внутри — такие же. `goalId` — внешняя, в ней не должно быть стадий; `managerId` не назван — ведёт руководитель внешней. Принимает и возвращает названный принимающий её или прямой внешней, нет — руководитель внешней: кто именно — `acceptors` в `listNestedGoals`, там же id. Возвращённую сдают снова тем же `submitGoal`; руководителя, срок и «как проверить» правят прежние `assignManager` и `changeProject`:

```bash
$P call projects.addGoal --user $U --input '{"goalId":"<id внешней>","name":"Меню","result":"Блюда с ценами на сайте","check":"Открыть с телефона","due":"2027-03-01"}'   # ответ — projectId вложенной; перед соседней — "before":"<её id>"
$P call projects.listNestedGoals --input '{"goalId":"<id внешней>"}'   # по порядку; все вложенные полиса — "polisId"
$P call projects.startGoal --user $U --input '{"projectId":"<id вложенной>"}'
$P call projects.submitGoal --user $U --input '{"projectId":"<id вложенной>","ready":"Меню на сайте","where":"example.org/menu"}'
$P call projects.listAwaitingGoals --input '{"polisId":"<polisId>"}'   # ждут приёмки или доделки
$P call projects.returnGoal --user $U --input '{"projectId":"<id вложенной>","words":"Нет цен на напитки"}'
$P call projects.acceptGoal --user $U --input '{"projectId":"<id вложенной>","basis":"customer","saidBy":"Гульнара","words":"цены верные"}'   # заказчик — у верхней; своими словами — "basis":"own"
$P call projects.stopProject --user $U --input '{"projectId":"<id вложенной>","reason":"Меню не нужно"}'   # вместе с тем, что внутри неё
```

Действия идут по одному на каталог данных: команда, пришедшая второй, ждёт первую и видит её запись. Ждёт дольше 10 секунд — отвечает `DATA_BUSY`: действие не исполнялось, повтори; в логе — какое и сколько ждало. Чтения не ждут. Держит очередь файл `.lock` в каталоге данных: удалять его не нужно, упавшая команда его отпускает.

**Задачу приложения командой не открыть, не сверить и не закрыть:** `openAppTask`, `closeAppTask` и `syncAppTasks` ответят `UNAUTHORIZED`, их зовёт только само приложение ([гайд](./connect-app-tasks.md#кому-можно)). Читать можно.

Ответы — JSON: человеку их показывает клиент API. Сессия агента и её разбор — [приём и разбор сессий](./sessions.md). Операции и их вход — [состояние](../state/index.md).

### Люди

Откуда люди, решает `USERS_URL`:

| `USERS_URL` | Люди |
|---|---|
| нет | файл `users.json` в `APP_DATA_DIR`, правится руками; в `production` — отказ запуска |
| адрес `http(s)://…` | сервис `open-users`: имя спрашивается каждый раз. Виденных раньше polis помнит на случай сбоя в `users-copy-cli.json` там же, у сервиса файл свой — `users-copy-service.json` |

```json
[{ "uuid": "5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6", "name": "Анна", "telegramId": 1001, "createdAt": 0 }]
```

- **Все четыре поля обязательны,** имя — в одну строку, `telegramId` — положительный и у каждого свой, `createdAt` — миллисекунды. Прежний `users.user.json` не читается.
- **Файл читается целиком:** одна неверная запись — и `SERVER_INTERNAL` отвечает каждое чтение, где называют людей, а любой вызов с `--user` падает. Какое поле не так — в строке `[error] getUsersByIds`. Исключение — имя с переводом строки или служебным знаком: файл читается, а `OUTPUT_VALIDATION` отвечает то, где человек назван.
- **`--user` с uuid, которого в людях нет, — гость:** читает, а действие отвечает `UNAUTHORIZED`. Проверить себя — `$P whoami --user $U`.
- **`SERVICE_UNAVAILABLE`** — сервис по `USERS_URL` не ответил, а человека нет и в копии.
- **Копию не удаляй:** по ней отвечаем, пока сервис молчит. Испорченная — сервис не запускается (код 3), а команда падает: отложи файл в сторону, копия наберётся заново, пока `open-users` отвечает. Две команды сразу делят одну копию, и кого-то она может потерять — вернётся со следующим ответом сервиса.
- **Номера Telegram** лежат в обоих файлах, а при людях из файла — ещё в журнале `oplog/`: каталог данных — вне git.

## Сервис

Другим приложениям этой же машины отвечает процесс сервиса; подключают его по [гайду](./connect.md). Открыты «Полис» и «Проекты» — чтения и действия — и чтения «Труда», «Истории» и «Приложений»; регистрация компании, хозяин полиса, передача цели, «Артефакты» и люди отвечают `OPERATION_NOT_FOUND`. Команда рядом, на том же `APP_DATA_DIR`, правит те же данные:

```bash
APP_MODE=development APP_PORT=4530 bun runners/service/src/main.ts   # APP_DATA_DIR — тот же
curl http://127.0.0.1:4530/health   # 200 «компаний — 1»; 503 — данные не читаются, причина в логе
```

| Переменная | Что |
|---|---|
| `APP_DATA_DIR` | каталог данных; его нет — отказ запуска, пустой годится |
| `APP_PORT` | порт, обязателен; `0` — любой свободный. Адрес — всегда `127.0.0.1` |
| `USERS_URL` | сервис людей, обязателен в `production` |
| `FEED_URL` | шина событий, по желанию: без неё [вести приложениям](./deploy-events.md) не уходят, и действие команды, у которого они есть, скажет об этом в stderr |
| `APP_MODE` | не задан — `production`: у команды — `development` |
| `MODEL_URL`, `MODEL_NAME`, `MODEL_KEY` | модель разбора сессий: адрес OpenAI-совместимого API без `/chat/completions`, имя, ключ. Все три или ни одной; нет — [разбор](./sessions.md) выключен, строка об этом при запуске |
| `INTAKE_PORT`, `INTAKE_KEYS` | [приём сессий по сети](./sessions.md#приём-по-сети): порт и ключи людей; порта нет — выключен, строка об этом при запуске |

На сервере процесс ставит и обновляет `scripts/deploy.sh` — [выкатка](./deploy.md).

- **Код выхода 3** и одна строка причины — настройка, занятый порт или файл компаний, который не читается.
- **Правка командой видна сервису сразу,** перезапуск не нужен.
- **Остановка** — `SIGTERM` или `SIGINT`: начатые запросы дорабатывают, код 0.
