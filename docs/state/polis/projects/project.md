<!-- dmg-core docs gen — не править -->

# Проект

Вид: Агрегат (`aggregate`) · id: `polis/projects/project`

Дело компании как сейчас: результат, кто ведёт, стадии и их приёмка, ушедшие из плана, чем закончено. Каждая перемена — ещё и событие: из них — история. Ни проект, ни стадия не удаляются.

Код: `platform/domain/src/projects/project/project.ar.ts`

## Связи

- ← Работает с агрегатом: [Принять вложенную цель](acceptGoal.md), [Принять стадию](acceptStage.md), [Завести цель внутри цели](addGoal.md), [Добавить стадию](addStage.md), [Назвать, сменить или снять принимающего](assignAcceptor.md), [Сменить руководителя цели](assignManager.md), [Отменить проект](cancelProject.md), [Сменить вид полиса](changePolisKind.md), [Изменить проект](changeProject.md), [Изменить стадию](changeStage.md), [Закрыть проект выполненным](completeProject.md), [Исправить свои слова](correctWords.md), [Завести проект](createProject.md), [«Текущие» полиса](getCurrent.md), [Проект](getProject.md), [Дать цели свой полис](giveOwnPolis.md), [Перенести прошлую цель](importGoal.md), [Вложенные цели, что ждут людей](listAwaitingGoals.md), [Дела под управлением](listDeals.md), [Вложенные цели](listNestedGoals.md), [Открытые проекты](listOpenProjects.md), [Проекты компании](listProjects.md), [Переместить цель](moveProject.md), [Перенести срок стадии](moveStageDue.md), [Убрать стадию](removeStage.md), [Вернуть вложенную цель](returnGoal.md), [Вернуть стадию](returnStage.md), [Разделить стадию](splitStage.md), [Начать вложенную цель](startGoal.md), [Начать стадию](startStage.md), [Остановить проект](stopProject.md), [Сдать вложенную цель](submitGoal.md), [Сдать стадию](submitStage.md), [Передать цель](transferProject.md)

## Состав

| Вид | Узлов |
|---|---|
| Доменное правило | 28 |
| [Событие](events.md) | 28 |
| [Ошибка](errors.md) | 26 |

## Доменное правило

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="acceptorIsHere"></a>Принимающий — организатор или участник полиса `polis/projects/project/acceptorIsHere` | Принимать может организатор или нынешний участник полиса, который управляет делом; член без этого, ушедший и посторонний — нет. |  | → Отказывает ошибкой: [Принимающий не из этого полиса](errors.md#project/PROJECT_ACCEPTOR_NOT_IN_POLIS)<br>← Проверяет правило: [Назвать, сменить или снять принимающего](assignAcceptor.md) |
| <a id="beforeNeighbour"></a>Соседняя стоит в той же цели `polis/projects/project/beforeNeighbour` | Как у addGoal; у верхней соседних нет, и before ей не нужен. |  | → Отказывает ошибкой: [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)<br>← Проверяет правило: [Перенести прошлую цель](importGoal.md) |
| <a id="daysPast"></a>Все дни уже наступили `polis/projects/project/daysPast` | Переносят прошлое: ни один день не позже сегодняшнего, по UTC. Порядок дней между собой не сверяется. |  | → Отказывает ошибкой: [День ещё не наступил](errors.md#project/PROJECT_DAY_AHEAD)<br>← Проверяет правило: [Перенести прошлую цель](importGoal.md) |
| <a id="goalNested"></a>Цель вложенная `polis/projects/project/goalNested` | Начинают, сдают, принимают и возвращают только цель, что стоит внутри другой; верхнюю, и закрытую, — нет. |  | → Отказывает ошибкой: [Цель верхняя](errors.md#project/PROJECT_NOT_NESTED)<br>← Проверяет правило: [Принять вложенную цель](acceptGoal.md), [Вернуть вложенную цель](returnGoal.md), [Начать вложенную цель](startGoal.md), [Сдать вложенную цель](submitGoal.md) |
| <a id="goalNotProject"></a>Названа цель, а не проект `polis/projects/project/goalNotProject` | У проекта свой полис: задачу ставят там, и закрытый проект — не цель. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Поставить задачу](createTask.md), [Переместить задачу](moveTask.md), [Открыть задачу приложения](openAppTask.md) |
| <a id="goalNotSubmitted"></a>Цель не ждёт приёмки `polis/projects/project/goalNotSubmitted` | В сданную вложенную цель задач не кладут: приёмка встала бы на готовой работе. Сначала её возвращают. |  | → Отказывает ошибкой: [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE)<br>← Проверяет правило: [Поставить задачу](createTask.md), [Переместить задачу](moveTask.md), [Открыть задачу приложения](openAppTask.md) |
| <a id="goalOpen"></a>Цель открыта `polis/projects/project/goalOpen` | В закрытую цель задач не кладут. |  | → Отказывает ошибкой: [Проект закрыт](errors.md#project/PROJECT_CLOSED)<br>← Проверяет правило: [Поставить задачу](createTask.md), [Переместить задачу](moveTask.md), [Открыть задачу приложения](openAppTask.md) |
| <a id="goalTop"></a>Цель верхняя `polis/projects/project/goalTop` | Стадии, свой полис, место в «Текущих» и другой полис — только у верхней цели; у вложенной всё это берётся у неё. |  | → Отказывает ошибкой: [Цель вложенная](errors.md#project/PROJECT_INSIDE_GOAL)<br>← Проверяет правило: [Добавить стадию](addStage.md), [Дать цели свой полис](giveOwnPolis.md), [Переместить цель](moveProject.md), [Передать цель](transferProject.md) |
| <a id="idFree"></a>Id свободен `polis/projects/project/idFree` | С названным id ещё нет ни проекта, ни полиса, ни задачи: история ищет по одному id. |  | → Отказывает ошибкой: [Id занят](errors.md#project/PROJECT_ID_TAKEN)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Завести проект](createProject.md), [Перенести прошлую цель](importGoal.md) |
| <a id="insideClosed"></a>Внутри дела всё закрыто `polis/projects/project/insideClosed` | У цели закрыты её задачи и вложенные цели; когда её останавливают, вложенные закроются с ней, а задачи закрыты на любой глубине. У проекта — дела, полисы и задачи прямо внутри своего полиса. Закрытое дело внутреннего уже не держит. |  | → Отказывает ошибкой: [Внутри дела ещё открыто](errors.md#project/PROJECT_INSIDE_OPEN)<br>← Проверяет правило: [Принять вложенную цель](acceptGoal.md), [Отменить проект](cancelProject.md), [Закрыть проект выполненным](completeProject.md), [Дать цели свой полис](giveOwnPolis.md), [Остановить проект](stopProject.md), [Сдать вложенную цель](submitGoal.md), [Передать цель](transferProject.md) |
| <a id="managerIsMember"></a>Руководитель проекта — член полиса `polis/projects/project/managerIsMember` | Вести цель может любой член полиса, с голосом или без; посторонний — нет. |  | → Отказывает ошибкой: [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Сменить руководителя цели](assignManager.md), [Завести проект](createProject.md), [Перенести прошлую цель](importGoal.md), [Передать цель](transferProject.md), [Сделать задачу целью](turnIntoGoal.md) |
| <a id="nameFree"></a>Имя свободно в полисе `polis/projects/project/nameFree` | Имени нет и не было ни у одного другого проекта этого полиса, и у закрытого; регистр и лишние пробелы не в счёт. Своё прежнее дело, закрытое сменой вида того же полиса, не в счёт. У проектов других полисов имя может быть таким же. Сверяют соседних: верхнего — с верхними, вложенную цель — с вложенными той же внешней. |  | → Отказывает ошибкой: [Имя занято](errors.md#project/PROJECT_NAME_TAKEN)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Сменить вид полиса](changePolisKind.md), [Изменить проект](changeProject.md), [Завести проект](createProject.md), [Перенести прошлую цель](importGoal.md), [Передать цель](transferProject.md), [Сделать задачу целью](turnIntoGoal.md) |
| <a id="neighbourHere"></a>Соседняя стоит в той же цели `polis/projects/project/neighbourHere` | Встать можно только перед вложенной той же внешней цели; перед закрытой — тоже. |  | → Отказывает ошибкой: [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md) |
| <a id="noGoalsInside"></a>Внутри целей не заводили `polis/projects/project/noGoalsInside` | Цель с вложенными, и закрытыми, другому полису не передают. Закрытая ответит сама. |  | → Отказывает ошибкой: [Внутри цели заводили другие](errors.md#project/PROJECT_HAS_GOALS)<br>← Проверяет правило: [Передать цель](transferProject.md) |
| <a id="noOwnPolis"></a>Это цель `polis/projects/project/noOwnPolis` | Руководителя меняют, другому полису передают, в «Текущие» и «Дела» перемещают и свой полис дают только цели: проектом со своим полисом руководит тот, кто ведёт этот полис, стоит он там же, где полис, а второй полис ему не нужен. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Сменить руководителя цели](assignManager.md), [Дать цели свой полис](giveOwnPolis.md), [Переместить цель](moveProject.md), [Передать цель](transferProject.md) |
| <a id="onePlan"></a>В цели либо стадии, либо вложенные `polis/projects/project/onePlan` | Считают то, что в плане сейчас: убранные и разделённые стадии и остановленные цели не мешают. У проекта со своим полисом вложенные — уже прошлое. |  | → Отказывает ошибкой: [План уже другой](errors.md#project/PROJECT_PLAN_BUSY)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Добавить стадию](addStage.md) |
| <a id="onlyAccepted"></a>Вложенную люди принимают `polis/projects/project/onlyAccepted` | Выполненной вложенную закрывает приёмка; без приёмки — только приложение, которое ведёт полис. Закрытая ответит сама: повтор слышит её исход. |  | → Отказывает ошибкой: [Цель вложенная](errors.md#project/PROJECT_INSIDE_GOAL)<br>← Проверяет правило: [Закрыть проект выполненным](completeProject.md) |
| <a id="outerHere"></a>Внешняя цель стоит в этом полисе `polis/projects/project/outerHere` | Кладут только внутрь цели того полиса, в который переносят. |  | → Отказывает ошибкой: [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)<br>← Проверяет правило: [Перенести прошлую цель](importGoal.md) |
| <a id="outerIsGoal"></a>Это цель `polis/projects/project/outerIsGoal` | Как у addGoal: в проект со своим полисом цель не кладут. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Перенести прошлую цель](importGoal.md) |
| <a id="outerNotSubmitted"></a>Внешняя цель не ждёт приёмки `polis/projects/project/outerNotSubmitted` | В сданную вложенную цель ничего не кладут: приёмка встала бы на готовой работе. Сначала её возвращают. |  | → Отказывает ошибкой: [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md) |
| <a id="outerNotWaiting"></a>Внешняя цель не ждёт приёмки `polis/projects/project/outerNotWaiting` | Как у addGoal: в сданную не кладут и закрытую. |  | → Отказывает ошибкой: [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE)<br>← Проверяет правило: [Перенести прошлую цель](importGoal.md) |
| <a id="outerOpen"></a>Внешняя цель открыта `polis/projects/project/outerOpen` | В закрытую цель новых не кладут. |  | → Отказывает ошибкой: [Проект закрыт](errors.md#project/PROJECT_CLOSED)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md) |
| <a id="outerPlan"></a>В цели либо стадии, либо вложенные `polis/projects/project/outerPlan` | Как у addGoal: в цель со стадиями вложенных не кладут. |  | → Отказывает ошибкой: [План уже другой](errors.md#project/PROJECT_PLAN_BUSY)<br>← Проверяет правило: [Перенести прошлую цель](importGoal.md) |
| <a id="outerTakes"></a>Открытая — в открытую `polis/projects/project/outerTakes` | Незакрытую цель в закрытую не кладут; закрытую — можно, внешняя при этом не открывается. |  | → Отказывает ошибкой: [Проект закрыт](errors.md#project/PROJECT_CLOSED)<br>← Проверяет правило: [Перенести прошлую цель](importGoal.md) |
| <a id="ownPolisFree"></a>У своего полиса ещё нет проекта `polis/projects/project/ownPolisFree` | Один полис — один проект, и закрытый проект полис занимает; не занимает закрытый тем, что полис сменил вид. |  | → Отказывает ошибкой: [У полиса уже есть проект](errors.md#project/PROJECT_OWN_POLIS_BUSY)<br>← Проверяет правило: [Сменить вид полиса](changePolisKind.md), [Завести проект](createProject.md), [Дать цели свой полис](giveOwnPolis.md) |
| <a id="ownPolisHere"></a>Свой полис стоит там же, где проект `polis/projects/project/ownPolisHere` | Он стоит прямо внутри полиса, где стоит дело. |  | → Отказывает ошибкой: [Полис проекта стоит не здесь](errors.md#project/PROJECT_OWN_POLIS_WRONG_PLACE)<br>← Проверяет правило: [Завести проект](createProject.md), [Дать цели свой полис](giveOwnPolis.md) |
| <a id="ownPolisIsProject"></a>Свой полис — полис-проект `polis/projects/project/ownPolisIsProject` | Подразделение и компания своим полисом проекта не бывают. |  | → Отказывает ошибкой: [Это не полис-проект](errors.md#project/PROJECT_OWN_POLIS_WRONG_KIND)<br>← Проверяет правило: [Завести проект](createProject.md), [Дать цели свой полис](giveOwnPolis.md) |
| <a id="reportGoalNotProject"></a>Названа цель, а не проект `polis/projects/project/reportGoalNotProject` | У проекта свой полис: отчёт о нём пишут туда. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Записать отчёт приложения](../reports/recordAppReport.md), [Написать отчёт о своей работе](../reports/writeReport.md) |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `happened` | object (поля — в Def, отпечаток 1912) | нет | Когда это случилось, если записали позже: `at` — день записи; нет — в день записи и случилось |
| `polisId` | string (uuid) | да | Идентификатор компании |
| `ownPolisId` | string (uuid) | нет | Свой полис проекта: руководит проектом тот, кто ведёт этот полис; нет — это цель, её ведёт названный человек. Называют при заведении или дают цели потом, giveOwnPolis, и насовсем |
| `current` | true | нет | Да — цель в «Текущих» своего полиса; нет — в «Делах», и у проекта со своим полисом. Меняет moveProject |
| `name` | string | да | Имя проекта |
| `formerNames` | string[] | да | Прежние имена, от старого к новому: другой проект компании их не возьмёт |
| `result` | string | да | Результат проекта |
| `resultChangedAt` | integer | нет | Когда правили результат; нет — тот же, что при заведении |
| `customer` | string | нет | Заказчик, как его назвали; нет — проект для себя |
| `managerId` | string (uuid) | нет | Кто ведёт цель; у проекта со своим полисом поля нет: его ведёт руководитель полиса |
| `acceptorId` | string (uuid) | нет | Кто принимает, возвращает и закрывает выполненным; нет — любой организатор управляющего полиса |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |
| `firstDue` | string (date) | нет | Первый названный срок проекта: остаётся, даже когда срок сняли; нет — не называли |
| `dueMoves` | integer | да | Переносы срока проекта; назвать впервые — не перенос |
| `state` | "open" \| "completed" \| "stopped" | да | Состояние проекта: открыт, выполнен, остановлен; отменён — остановлен с признаком cancelled, полис стал другого вида — с became |
| `closed` | object (поля — в Def, отпечаток 6395) | нет | Кто и когда закрыл; нет — открыт |
| `stages` | object[] (поля — в Def, отпечаток 7d94) | да | План: стадии в том порядке, в котором их делают |
| `dropped` | object[] (поля — в Def, отпечаток 2a38) | да | Убранные и разделённые стадии, в порядке ухода из плана |
| `stageDueMoves` | integer | да | Переносы срока у всех стадий, и у ушедших |
| `addedAfterStart` | integer | да | Сколько стадий добавили после начала первой; части разделённых не в счёт |
| `lastRecord` | integer | да | Номер последней записи в истории |
| `nested` | object (поля — в Def, отпечаток ed8a) | нет | Место внутри другой цели и ход; нет — верхняя |

Незнакомые поля — отказ.
