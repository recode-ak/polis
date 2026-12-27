# Фаза 1 — поручить и закрыть

**Назначение:** задача исполнителю в «Текущих» полиса, от заведения до закрытия; критерии К2, К4 и К1 без цели из [описания](../spec.md). Устройство — [план](../plan.md), §§ 1, 2, 4.

**Режим:** тесты раньше кода; новое поведение, прежнее не меняется.

## Границы

- **Входит:** агрегат `task` в модуле `projects`; `createTask`, `completeTask`, `declineTask`, `cancelTask`, `getTask`, `listPersonTasks`; история задачи; файл данных, снимок, проверка при выкатке; договор и память для приложений.
- **Не входит:** задача внутри цели, список людей, смена людей, перемещение, запрет закрыть дело с задачами, `getCurrent`, гайды `connect*`. Полей и отказов под них не заводить.
- **Нельзя:** новые зависимости, `node_modules`, `data/`, сервер, push. Выпуска после этой фазы нет.

## Что уже есть

| Нужно | Где |
|---|---|
| заготовка второго агрегата | `bun run gen aggregate projects.task --write`, затем `gen uc projects.task <имя>`; без `--write` — показывает файлы |
| образец состояния, событий, отказов, класса | `platform/domain/src/projects/project/project.{state,events,errors,ar}.ts` |
| номер и автор записи | `nextRecord`, `RecordFields` из `@polis/kernel` |
| кто член, организатор | `Company` (`projects/project/company.ts`) по ответу `GetPolisUcDef` |
| кто участник сейчас | `Acceptors` там же: у последнего периода `GetParticipantsUcDef` нет `gone`. `Acceptors` берёт организатора, а здесь нужен любой член: вынеси проверку участника, не копируй |
| хозяин полиса, полис открыт | `ProjectRules.rules.sentByPolisOwner`, `polisOpen`; отправитель — `senderOf` из `backend/projects/src/project/project-access.ts` |
| id свободен | правило `idFree` и `fetch` у `create-project.uc.ts`: и репозиторий, и `records.of(id)` |
| имена людей | `GetUsersByIdsUcDef` и `PeopleAnswer.names`; образец — `get-project.uc.ts` |
| стенд операций | `backend/projects/src/project/uc/project-uc.fixture.ts`: люди, `members`, `participants`, `owners` |

## Состояние

`strictObject`, поля базы и:

| Поле | Что |
|---|---|
| `polisId` | в «Текущих» какого полиса лежит |
| `text` | что сделать, одна строка (`TextFields.line`), на входе — `TextLimits.line` |
| `due?` | день; прошедший можно |
| `authorId` | кто поставил |
| `assignee` | `{ personId, how, at }`; `how` — `assigned` или `taken`, здесь ставится только первое |
| `state` | `active`, `done`, `declined`, `cancelled` |
| `closed?` | `{ record, by, at, reason? }` |
| `lastRecord` | номер последней записи |

Состояния — полем и методом `isOpen`, как у `ProjectAr`, а не `transitions` в Def: на все закрытые отказ один, `TASK_CLOSED` со `state`.

## Контракты

Действия: `callers: ['user', 'system']`, `visible: true`, `Def` и `External…UcDef` без `calls`. Чтения — ещё и `guest`, `allowAll`.

| Операция | Право | Действие | Ответ |
|---|---|---|---|
| `createTask { taskId?, polisId, text, due?, assigneeId }` | член полиса | заводит, `active`, `how: 'assigned'` | `{ taskId }` |
| `completeTask { taskId }` | исполнитель, пока он член или участник, или любой организатор | `done` | `{}` |
| `declineTask { taskId, reason }` | только исполнитель, пока он член или участник | `declined` | `{}` |
| `cancelTask { taskId, reason }` | автор, пока он член, или любой организатор | `cancelled` | `{}` |
| `getTask { taskId }` | любой | — | ниже |
| `listPersonTasks { personId }` | любой | — | открытые задачи, где он исполнитель, по всем полисам, по `createdAt`, давние первыми |

- Назначить можно и себя. Участник задачу не ставит, но исполнителем бывает.
- Организатор отменяет и отмечает выполненной, здесь ли автор и исполнитель, — неважно (259). `closed.by` и запись называют того, кто сделал, `assignee` прежний. Отказаться за исполнителя он не может: для этого есть отмена. Правка текста и срока, `changeTask`, — фаза 3.
- **`getTask`:** `taskId`, `polis { polisId, name }`, `text`, `due?`, `author?`, `assignee? { person, how, at, left }`, `vacant`, `state`, `since`, `closed? { at, by?, reason? }`. `left` — исполнитель больше не член и не участник; `vacant` — задача открыта, а исполнителя нет.
- **`listPersonTasks`:** массив `{ taskId, polis, text, due?, author?, state, since }`; имена полисов — одним `ListPolisesUcDef`. Ушёл ли человек из полиса, список не говорит.
- `author` и `assignee` в ответах необязательны, `state` и `how` — строка с описанием «могут появиться новые»: будущую задачу приложения без автора-человека сегодняшний клиент обязан прочесть.

### Отказы, по порядку

- **Заведение:** ввод → `POLIS_NOT_FOUND` → `ACCESS_DENIED` → `TASK_ID_TAKEN` → `POLIS_OWNER_APP_OTHER` → `POLIS_CLOSED` → `TASK_PERSON_NOT_HERE { personId }`.
- **Остальные действия:** ввод → `TASK_NOT_FOUND` → `ACCESS_DENIED` → `POLIS_OWNER_APP_OTHER` → `TASK_CLOSED { state }`.
- **Повтор** — тот же порядок: `TASK_ID_TAKEN` у заведения, `TASK_CLOSED` со своим `state` у остальных. Ни версии, ни события он не добавляет.

### События

`projects.task.created { polisId, text, due?, assigneeId }`, `completed {}`, `declined { reason }`, `cancelled { reason }` — у каждого ещё `RecordFields`.

### История

- В `history.state.ts`, `history-answer.ts` и `get-history.uc.ts` — третий объект, `task`. В ответе вместо `assigneeId` — `assignee`, человек; `reason` — слова с редакциями, как у проекта.
- Отбор по человеку: `created` — об исполнителе.
- Тексты «Истории», где назван только полис и проект, — поправить.

## Данные

- Файл `projects.task.json` в каталоге данных; репозиторий — `TaskJsonRepo`, для памяти — `TaskMemoryRepo`, образцы рядом. Порт: `findById`, `findOpenByAssignee(personId)`. Порядок строк в файле меняется при записи — сортируй по `createdAt`.
- `scripts/backup.sh`: файл задач — шестым в `counts`, `lost`, `NONE`, обоих `read` и сообщениях; копируется после событий, до проектов. Снимок без него — прежний и годный.
- `scripts/deploy.sh`, `readable()`: задачи — в `objects`.
- `docs/guides/restore.md`, `docs/guides/deploy.md`: назвать файл там, где названы соседние.

## Договор и память

- `ExternalProjectsModuleDef`, `platform/domain/src/projects/contract.ts`, `connect/src/projects.ts` — шесть операций и `TaskErrors`.
- `connect/src/companies-transport.ts` — `taskRepo` в памяти, пустой; примеров задач в `project({ … })` не заводить.

## Сохраняемое поведение

- Операции и ответы «Полиса», «Проектов», «Труда» — те же; закрытие дела на задачи пока не смотрит.
- `getHistory` полиса и проекта — тот же ответ.
- Каталог данных без файла задач открывается: задач нет.

## Случаи

**Агрегат** (`task.ar.test.ts`): заведение — поля и событие; каждое закрытие — состояние, `closed`, событие с номером; закрытие закрытой — `TASK_CLOSED`, версия и события прежние; незнакомое поле — исключение.

**Право** (`task.policy.test.ts`): исполнитель — член, участник, вышедший; автор — член, вышедший; организатор выполняет и отменяет во всех этих случаях, но не отказывается.

**Операции** (`*.uc.test.ts` на стенде):

1. Ставит организатор, рядовой член; участник, посторонний — `ACCESS_DENIED`; гость — отказ.
2. Исполнитель — член, участник, сам автор; посторонний и ушедший участник — `TASK_PERSON_NOT_HERE`.
3. `taskId` занят задачей; занят историей полиса — `TASK_ID_TAKEN` в обоих.
4. Полис закрыт; хозяин чужой; команда `polis` — можно.
5. Выполнил, отказался, отменил; каждое — чужими руками: выполнил автор, отказались автор и организатор, отменил исполнитель — отказ; выполнил и отменил организатор — можно; каждое — дважды.
6. Без причины отказ и отмена — `INPUT_VALIDATION`; пределы длины — как в `input-limits.test.ts`.
7. Исполнитель вышел: `left` и `vacant`, сам выполнить не может, организатор отмечает выполненной, автор отменяет.
8. Автор вышел: сам не отменяет, организатор — да, как и при авторе.
9. `listPersonTasks`: два полиса, давние первыми, закрытых нет, чужих нет; сервис людей молчит — ответ без имён.

**Сборка** (`runners/assembly/src/app.tasks.test.ts`): завести → выполнить на диске, история по `taskId`; два `completeTask` разом — один успех, один `TASK_CLOSED`, событие одно.

**Договор:** шаги в `connect/src/actions.test.ts` и `repeat.test.ts` — по сети и в памяти одно и то же; `RepoContract` — для репозитория.

**Скрипты** тестами не покрыты. Проверь руками на временном каталоге с выдуманными данными: снимок с задачами; снимок поверх прежнего, без них; пропала задача — снимок отказал. Вывод — в «Сдачу».

## Критерии приёмки

| Команда | Итог |
|---|---|
| `bun test platform/domain/src/projects/task backend/projects/src/task` | зелёное; до кода — красное, назови, чем падало |
| `bun test runners/assembly/src/app.tasks.test.ts connect/src` | зелёное |
| `bun run docs:gen`, затем `bun run check` | зелёное, прежние тесты не ослаблены |

Мутации — на `task.ar.ts` и `task.policy.ts`.

## Документы

- `platform/domain/docs/projects.md` — раздел «Задача»: зачем, правила, почему второй агрегат (доводы — §1 плана); `history.md` — третий объект.
- `docs/invariants/README.md` — новая строка со следующим номером: кто ставит, закрывает и отменяет задачу. И18, И20, И21, И26, И29, И38 — назвать и задачу, где правило её держит.
- `docs/glossary.md` — «задача», «исполнитель». `CHANGELOG.md`, «Готовится» — новые операции и третий `object` в истории.

## Если не сходится

Бриф спорит с кодом или правилом платформы — остановись и спроси координатора; мелкое реши сам и запиши в «Сдачу».

## Сдача

Пишет исполнитель: статус, отступления от брифа, что было красным, проверки с итогами, что не проверено.
