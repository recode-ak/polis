# Фаза 4 — «Текущие» и цель из задачи

**Назначение:** цель стоит в «Делах» или в «Текущих» и перемещается между ними; «Текущие» полиса — одним ответом; задача становится целью. Критерии К5, К7 и К8 о цели [описания](../spec.md); [план](../plan.md), § 3 и 5.

**Режим:** тесты раньше кода; прежнее меняется, только где названо.

**Критерии.** Закрыты: К1 и К6 — фазы 1–2, К2 и К4 — 1 и 3, К3 и К9 — 3, К8 о задаче — 2. К10 — фаза 5. Не потерять: К2 — повтор новых действий; К6 — цель в «Текущих» держит проект; К9 — способ у ставшей целью.

## Границы

- **Входит:** `getCurrent`, `moveProject`, `turnIntoGoal`; `current` у `createProject` и в ответах; «История», договор.
- **Не входит:** гайды `connect*`, проба прежним тегом и на копии данных (фаза 5); вложенные цели.
- **Нельзя:** новые зависимости, `node_modules`, `data/`, сервер, push.

## Что уже есть

Домен — `platform/domain/src/projects/`, операции — `backend/projects/src/`.

| Нужно | Где |
|---|---|
| заготовка | `bun run gen uc projects.project <имя>`, `projects.task <имя>` |
| необязательный признак, хранится только `true` | `ClosingFields.cancelled` |
| поле снимается той же записью | `giveOwnPolis` в `project.ar.ts`, `acceptorId` |
| право по полису, где дело стоит | `load` в `give-own-polis.uc.ts` |
| проверка входа целиком | `v.check` в `create-project.uc.ts` |
| элементы списков | `list-projects.uc.ts` — сборку вынеси в общий файл, не копируй; `task/task-view.ts` |
| стенды | `project-uc.fixture.ts`, `task-uc.fixture.ts` |

## Место цели

- `ProjectState.current?: true`; нет — «Дела». Прежние записи годны, файл тот же. Вместе с `ownPolisId` не бывает: проверка в схеме состояния.
- **`createProject { …, current?: true }`**; с `ownPolisId` — `INPUT_VALIDATION`. В `created` — `current?: true`.
- **Ответы:** `listProjects` и `getProject` — тот же состав и порядок, прибавилось `current?: true`, и у закрытой. Цель из «Текущих» из `listProjects` не прятать. `listOpenProjects`, `listTasks`, `listPersonTasks` — как были.

### `moveProject { projectId, current: boolean }` → `{}`

| | `moveProject` | `transferProject` | `moveTask` |
|---|---|---|---|
| Что | цель: «Дела» ↔ «Текущие» | цель в другой полис | задача: цель ↔ «Текущие» |
| Кто | организатор полиса, где она стоит | организатор обоих | автор или организатор |
| Причина | нет | нужна | нет |
| Открытые задачи внутри | не мешают, едут с ней | отказ | — |

- Руководитель цели, не организатор, — `ACCESS_DENIED`.
- Id, имя, люди, принимающий, срок, стадии — прежние. **В задачи ничего не пишется:** у них `goalId`.
- **Отказы, по порядку:** ввод → `PROJECT_NOT_FOUND` → `ACCESS_DENIED` → `PROJECT_HAS_OWN_POLIS` → `POLIS_OWNER_APP_OTHER` → `PROJECT_CLOSED` → `PROJECT_NOTHING_CHANGED`; он же — ответ на повтор.

### Соседние действия

- **`giveOwnPolis`** снимает `current` той же записью: в `ownPolisGiven` — `current: false`, `was.current: true`; не стояла в «Текущих» — полей нет.
- **`transferProject`** место сохраняет: из «Текущих» — в «Текущие» нового полиса; в записи о месте ничего.
- **`changePolisKind`** — код прежний: «Текущие» остаются при полисе, новое дело — без `current`.
- **Закрыть проект** с открытой целью в «Текущих» нельзя: `PROJECT_INSIDE_OPEN`, цель — в `projects`. `insideClosed` уже так работает; нужен тест.

## `getCurrent { polisId }` → `{ goals, tasks }`

- Любой, и гость. `goals` — элемент `listProjects`, `tasks` — элемент `listTasks`.
- Только открытое: цели с `current`, задачи без `goalId`. Давние первыми, по дню заведения: перемещённая места в порядке не меняет.
- Задач внутри этих целей здесь нет: они в `listTasks { goalId }`.
- Полис закрыт — пустые списки; полиса нет — `POLIS_NOT_FOUND`.

## `turnIntoGoal { taskId, name?, result, managerId, due? }` → `{ projectId }`

**Право** — организатор полиса задачи; автор и исполнитель без этого — нет. Бери `ProjectPolicy.canOrganize`: `canCancel` пускает автора.

| Что у цели | Откуда |
|---|---|
| id | новый, даёт сервер. Id задачи не годится: «История» ищет по одному id. Повтор узнают по `taskId` |
| имя | `name`, нет — текст задачи; предел у них один |
| `result`, `managerId` | назвали; руководитель — член полиса. Исполнителя не подставлять: он бывает участником, у ждущей его нет |
| срок | назвали; нет — срок задачи; `null` — без срока |
| место | `current: true`, в полисе задачи |

Стадий, заказчика, принимающего нет. Причину не спрашиваем.

**У задачи:** `state: 'became'`, `closed { …, projectId }`. Годится и ждущая. Исполнитель, `how`, список остаются в ней (К9), в цель не переходят; из `listPersonTasks` и `getCurrent` задача уходит.

**Связь:** от задачи — `closed.projectId`; от цели — `fromTask { taskId, text }` в её событии `created`. В состоянии цели поля нет.

**Задача внутри цели** — новый отказ `TASK_INSIDE_GOAL { goalId }`, `conflict`: вложенных целей нет, а молча менять место нельзя. Описание подсказывает: сначала `moveTask` с `goalId: null`.

### Две записи и сбой

Обе — под одним `DataLock`, но не атомарно: `UnitOfWork` пишет по одному, в порядке `register`. **Сначала задача, потом цель.**

| Что нашли | Что делаем |
|---|---|
| задача открыта | закрываем `became` с новым id, заводим цель |
| `became`, цели с `closed.projectId` нет | **починка:** задачу не трогаем, заводим цель с этим id по нынешнему вводу |
| `became`, цель есть, хоть закрытая или в другом полисе | `TASK_CLOSED { state, projectId }` |
| закрыта иначе | `TASK_CLOSED { state }` |

- Цель ищи по id, не по полису.
- Ввод починки может отличаться от первого, поэтому в событии `became` — только `projectId`, без имени.
- До починки `getTask` называет id, а `getProject` отвечает `PROJECT_NOT_FOUND`: сказать в описании.
- Запись цели упала исключением — событие `became` уходит. Процесс убит между записями — его в истории не будет, состояние верно; так у любой операции, своей защиты не заводить.

**Отказы, по порядку:** ввод → `TASK_NOT_FOUND` → `ACCESS_DENIED` → `POLIS_OWNER_APP_OTHER` → `TASK_CLOSED` → `TASK_INSIDE_GOAL` → `POLIS_CLOSED` → `PROJECT_MANAGER_NOT_MEMBER` → `PROJECT_NAME_TAKEN`.

`TASK_CLOSED` здесь даёт правило, до имени: иначе повтор споткнулся бы о свою же цель.

## События и история

| Событие | Новое |
|---|---|
| `project.created` | `current?: true`, `fromTask?` |
| `project.changed` | `current?: boolean`, `was.current?: boolean` — оба, `true` и `false` |
| `project.ownPolisGiven` | `current?: false`, `was.current?: true` |
| `task.became` | `projectId`; автор — `by` |

- Перемещение — вид `changed`, не новый: незнакомый вид закрыл бы прежнему тегу всю историю дела.
- **Отбор по человеку:** перемещение и `became` — ни о ком; `created` цели — о руководителе, как было.
- `get-history.uc.ts` пересобирает `was` у `ownPolisGiven` и теряет незнакомое: `was.current` перенеси.
- `became` — в `TaskRecordVo` (`history-answer.ts`).

## Договор

- `ExternalProjectsModuleDef`, `projects/contract.ts`, `connect/src/projects.ts` — три операции.
- Необязательные `current`, `closed.projectId`, `TASK_CLOSED.projectId`. В `TaskStateText` — `became`. У дела `closed.became` — другое, вид полиса.
- **Прежний тег `v0.11.0`:** схемы ответов и событий — `v.object`, новое поле отбросят; перемещение он увидит пустой правкой. Задач он не знает.
- **Прежний сервис:** `current` на входе — `INPUT_VALIDATION`, новые операции — `OPERATION_NOT_FOUND`. Дело с `current` он не прочтёт: после первой цели в «Текущих» назад — только со снимком.

## Случаи

**Агрегаты:** цель с `current` и без; туда и обратно, прежнее место, закрытая; `giveOwnPolis` из «Текущих» и из «Дел»; `transfer` сохраняет место; `current` с `ownPolisId` схема не принимает; прежняя запись читается. Задача: `became` из ждущей, назначенной, взятой — `how` и список на месте; из каждой закрытой — отказ.

**Право:** `moveProject` — организатор, руководитель цели, член, посторонний; `turnIntoGoal` — организатор, автор, исполнитель; `getCurrent` — гость.

**Операции:**

1. Каждый отказ по порядку, соседние пары; каждое действие дважды, повтор ничего не пишет.
2. Цель с открытой и закрытой задачей переместили: задачи не записаны, `listTasks { goalId }` тот же.
3. `getCurrent`: цель в «Делах», закрытое, задача в цели, другой полис — не попали; порядок; ушедший исполнитель — `vacant`.
4. `turnIntoGoal`: имя и срок названы, не названы, `due: null`; имя занято закрытым делом — задача открыта.
5. **Сбой:** `save` цели бросает — задача `became`, цели нет; повтор с другим `name` заводит её с тем же id, версия задачи прежняя; третий вызов — `TASK_CLOSED` с id.
6. Починка: имя уже занято — отказ, с другим именем проходит.
7. Повтор, когда цель закрыта, передана или стала проектом, — `TASK_CLOSED`.
8. Закрыть проект с целью в «Текущих» тремя исходами — отказ.

**Сборка** (`app.tasks.test.ts`): `Promise.all` двух `turnIntoGoal` — одна цель, второму `TASK_CLOSED` с её id; `turnIntoGoal` и `completeTask` разом — один успех. Обе истории читаются, `checkRecords` проходит.

**Договор:** `actions.test.ts`, `repeat.test.ts`; перечни `owner-app.test.ts`, `organizers.test.ts`, `app.events.test.ts`, `input-limits.test.ts`.

## Критерии приёмки

| Команда | Итог |
|---|---|
| `bun test platform/domain/src backend/projects/src backend/history/src` | зелёное; до кода — красное, назови, чем падало |
| `bun test runners/assembly/src connect/src` | зелёное |
| `bun run docs:gen`, `bun run check` | зелёное |

Мутации — `project.ar.ts`, `task.ar.ts`, `task.policy.ts`, `task.rules.ts`, новые операции.

## Документы

О построенном — «выйдет со следующим выпуском».

- `platform/domain/docs/projects.md`, `history.md`; `docs/invariants/README.md` — И21, И37, И41; `docs/glossary.md` — «Текущие», «цель», «задача»; `docs/polis-and-delo.md`.
- `CHANGELOG.md`, «Готовится»: операции, поля, возврат на `v0.11.0`.
- Описания в коде: `transferProject`, `giveOwnPolis`, `PROJECT_NOTHING_CHANGED`, `PROJECT_HAS_OWN_POLIS`, `TASK_CLOSED`.

## Если не сходится

Бриф спорит с кодом — спроси координатора; мелкое реши сам и запиши в «Сдачу».
