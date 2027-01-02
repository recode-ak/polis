<!-- dmg-core docs gen — не править -->

# Проект

Вид: Агрегат (`aggregate`) · id: `polis/projects/project`

Дело компании как сейчас: результат, кто ведёт и кто принимает, у вложенной цели — её ход, чем закончено. Каждая перемена — ещё и событие: из них — история. Проект не удаляется.

Код: `platform/domain/src/projects/project/project.ar.ts`

## Связи

- ← Работает с агрегатом: [Принять вложенную цель](acceptGoal.md), [Завести цель внутри цели](addGoal.md), [Назвать, сменить или снять принимающего](assignAcceptor.md), [Сменить руководителя цели](assignManager.md), [Отменить проект](cancelProject.md), [Сменить вид полиса](changePolisKind.md), [Изменить проект](changeProject.md), [Закрыть проект выполненным](completeProject.md), [Исправить свои слова](correctWords.md), [Завести проект](createProject.md), [«Текущие» полиса](getCurrent.md), [Проект](getProject.md), [Дать цели свой полис](giveOwnPolis.md), [Вложенные цели, что ждут людей](listAwaitingGoals.md), [Ход дел](listDealSteps.md), [Дела под управлением](listDeals.md), [Вложенные цели](listNestedGoals.md), [Открытые проекты](listOpenProjects.md), [Проекты компании](listProjects.md), [Переместить цель](moveProject.md), [Вернуть вложенную цель](returnGoal.md), [Начать вложенную цель](startGoal.md), [Остановить проект](stopProject.md), [Сдать вложенную цель](submitGoal.md), [Передать цель](transferProject.md)

## Состав

| Вид | Узлов |
|---|---|
| Доменное правило | 25 |
| [Событие](events.md) | 16 |
| [Ошибка](errors.md) | 23 |

## Доменное правило

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="acceptorIsHere"></a>Принимающий — организатор или участник полиса `polis/projects/project/acceptorIsHere` | Принимать может организатор или нынешний участник полиса, который управляет делом; член без этого, ушедший и посторонний — нет. |  | → Отказывает ошибкой: [Принимающий не из этого полиса](errors.md#project/PROJECT_ACCEPTOR_NOT_IN_POLIS)<br>← Проверяет правило: [Назвать, сменить или снять принимающего](assignAcceptor.md) |
| <a id="agentAlone"></a>Агент людей не зовёт `polis/projects/project/agentAlone` | Агент ставит задачу только себе, без людей: поручает людям человек. |  | → Отказывает ошибкой: [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY)<br>← Проверяет правило: [Поставить задачу](createTask.md) |
| <a id="agentCompletes"></a>Агент выполняет свою задачу или задачу поручившего `polis/projects/project/agentCompletes` | Без людей — или ту, где исполнитель — человек, за которого он действует, и больше никто не назван. Остальные закрывают люди. |  | → Отказывает ошибкой: [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY)<br>← Проверяет правило: [Выполнить задачу](completeTask.md) |
| <a id="agentInNested"></a>Агент — только вложенную цель `polis/projects/project/agentInNested` | Сам проект, верхнюю цель, меняет и отменяет человек; агенту — только вложенные. |  | → Отказывает ошибкой: [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY)<br>← Проверяет правило: [Отменить проект](cancelProject.md), [Изменить проект](changeProject.md) |
| <a id="agentTask"></a>Агент ведёт только задачи без людей `polis/projects/project/agentTask` | Порученную людям меняет и отменяет человек. Поручили людям задачу агента — агент её больше не ведёт. |  | → Отказывает ошибкой: [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY)<br>← Проверяет правило: [Отменить задачу](cancelTask.md), [Исправить задачу](changeTask.md) |
| <a id="byPerson"></a>Делает человек, а не агент `polis/projects/project/byPerson` | Агенту по поручению человека это нельзя, назван у полиса хозяин или нет. |  | → Отказывает ошибкой: [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY)<br>← Проверяет правило: [Назвать, сменить или снять принимающего](assignAcceptor.md), [Сменить руководителя цели](assignManager.md), [Поручить задачу другим](assignTask.md), [Сменить вид полиса](changePolisKind.md), [Закрыть проект выполненным](completeProject.md), [Исправить свои слова](correctWords.md), [Завести проект](createProject.md), [Отказаться от задачи](declineTask.md), [Стереть слова о сделанном](eraseTaskWords.md), [Дать цели свой полис](giveOwnPolis.md), [Переместить цель](moveProject.md), [Переместить задачу](moveTask.md), [Сказать, что сделано](sayTaskWords.md), [Остановить проект](stopProject.md), [Взять задачу](takeTask.md), [Передать цель](transferProject.md), [Сделать задачу целью](turnIntoGoal.md) |
| <a id="goalNested"></a>Цель вложенная `polis/projects/project/goalNested` | Начинают, сдают, принимают и возвращают только цель, что стоит внутри другой; верхнюю, и закрытую, — нет. |  | → Отказывает ошибкой: [Цель верхняя](errors.md#project/PROJECT_NOT_NESTED)<br>← Проверяет правило: [Принять вложенную цель](acceptGoal.md), [Вернуть вложенную цель](returnGoal.md), [Начать вложенную цель](startGoal.md), [Сдать вложенную цель](submitGoal.md) |
| <a id="goalNotProject"></a>Названа цель, а не проект `polis/projects/project/goalNotProject` | У проекта свой полис: задачу ставят там, и закрытый проект — не цель. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Поставить задачу](createTask.md), [Переместить задачу](moveTask.md), [Открыть задачу приложения](openAppTask.md) |
| <a id="goalNotSubmitted"></a>Цель не ждёт приёмки `polis/projects/project/goalNotSubmitted` | В сданную вложенную цель задач не кладут: приёмка встала бы на готовой работе. Сначала её возвращают. |  | → Отказывает ошибкой: [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE)<br>← Проверяет правило: [Поставить задачу](createTask.md), [Переместить задачу](moveTask.md), [Открыть задачу приложения](openAppTask.md) |
| <a id="goalOpen"></a>Цель открыта `polis/projects/project/goalOpen` | В закрытую цель задач не кладут. |  | → Отказывает ошибкой: [Проект закрыт](errors.md#project/PROJECT_CLOSED)<br>← Проверяет правило: [Поставить задачу](createTask.md), [Переместить задачу](moveTask.md), [Открыть задачу приложения](openAppTask.md) |
| <a id="goalTop"></a>Цель верхняя `polis/projects/project/goalTop` | Свой полис, место в «Текущих» и другой полис — только у верхней цели; у вложенной всё это берётся у неё. |  | → Отказывает ошибкой: [Цель вложенная](errors.md#project/PROJECT_INSIDE_GOAL)<br>← Проверяет правило: [Дать цели свой полис](giveOwnPolis.md), [Переместить цель](moveProject.md), [Передать цель](transferProject.md) |
| <a id="idFree"></a>Id свободен `polis/projects/project/idFree` | С названным id ещё нет ни проекта, ни полиса, ни задачи: история ищет по одному id. |  | → Отказывает ошибкой: [Id занят](errors.md#project/PROJECT_ID_TAKEN)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Завести проект](createProject.md) |
| <a id="insideClosed"></a>Внутри дела всё закрыто `polis/projects/project/insideClosed` | У цели закрыты её задачи и вложенные цели; когда её останавливают, вложенные закроются с ней, а задачи закрыты на любой глубине. У проекта — дела, полисы и задачи прямо внутри своего полиса. Закрытое дело внутреннего уже не держит. |  | → Отказывает ошибкой: [Внутри дела ещё открыто](errors.md#project/PROJECT_INSIDE_OPEN)<br>← Проверяет правило: [Принять вложенную цель](acceptGoal.md), [Отменить проект](cancelProject.md), [Закрыть проект выполненным](completeProject.md), [Дать цели свой полис](giveOwnPolis.md), [Остановить проект](stopProject.md), [Сдать вложенную цель](submitGoal.md), [Передать цель](transferProject.md) |
| <a id="managerIsMember"></a>Руководитель проекта — член полиса `polis/projects/project/managerIsMember` | Вести цель может любой член полиса, с голосом или без; посторонний — нет. |  | → Отказывает ошибкой: [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Сменить руководителя цели](assignManager.md), [Завести проект](createProject.md), [Передать цель](transferProject.md), [Сделать задачу целью](turnIntoGoal.md) |
| <a id="nameFree"></a>Имя свободно в полисе `polis/projects/project/nameFree` | Имени нет и не было ни у одного другого проекта этого полиса, и у закрытого; регистр и лишние пробелы не в счёт. Своё прежнее дело, закрытое сменой вида того же полиса, не в счёт. У проектов других полисов имя может быть таким же. Сверяют соседних: верхнего — с верхними, вложенную цель — с вложенными той же внешней. |  | → Отказывает ошибкой: [Имя занято](errors.md#project/PROJECT_NAME_TAKEN)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Сменить вид полиса](changePolisKind.md), [Изменить проект](changeProject.md), [Завести проект](createProject.md), [Передать цель](transferProject.md), [Сделать задачу целью](turnIntoGoal.md) |
| <a id="neighbourHere"></a>Соседняя стоит в той же цели `polis/projects/project/neighbourHere` | Встать можно только перед вложенной той же внешней цели; перед закрытой — тоже. |  | → Отказывает ошибкой: [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md) |
| <a id="noGoalsInside"></a>Внутри целей не заводили `polis/projects/project/noGoalsInside` | Цель с вложенными, и закрытыми, другому полису не передают. Закрытая ответит сама. |  | → Отказывает ошибкой: [Внутри цели заводили другие](errors.md#project/PROJECT_HAS_GOALS)<br>← Проверяет правило: [Передать цель](transferProject.md) |
| <a id="noOwnPolis"></a>Это цель `polis/projects/project/noOwnPolis` | Руководителя меняют, другому полису передают, в «Текущие» и «Дела» перемещают и свой полис дают только цели: проектом со своим полисом руководит тот, кто ведёт этот полис, стоит он там же, где полис, а второй полис ему не нужен. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md), [Сменить руководителя цели](assignManager.md), [Дать цели свой полис](giveOwnPolis.md), [Переместить цель](moveProject.md), [Передать цель](transferProject.md) |
| <a id="onlyAccepted"></a>Вложенную люди принимают `polis/projects/project/onlyAccepted` | Выполненной вложенную закрывает приёмка; без приёмки — только приложение, которое ведёт полис. Закрытая ответит сама: повтор слышит её исход. |  | → Отказывает ошибкой: [Цель вложенная](errors.md#project/PROJECT_INSIDE_GOAL)<br>← Проверяет правило: [Закрыть проект выполненным](completeProject.md) |
| <a id="outerNotSubmitted"></a>Внешняя цель не ждёт приёмки `polis/projects/project/outerNotSubmitted` | В сданную вложенную цель ничего не кладут: приёмка встала бы на готовой работе. Сначала её возвращают. |  | → Отказывает ошибкой: [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md) |
| <a id="outerOpen"></a>Внешняя цель открыта `polis/projects/project/outerOpen` | В закрытую цель новых не кладут. |  | → Отказывает ошибкой: [Проект закрыт](errors.md#project/PROJECT_CLOSED)<br>← Проверяет правило: [Завести цель внутри цели](addGoal.md) |
| <a id="ownPolisFree"></a>У своего полиса ещё нет проекта `polis/projects/project/ownPolisFree` | Один полис — один проект, и закрытый проект полис занимает; не занимает закрытый тем, что полис сменил вид. |  | → Отказывает ошибкой: [У полиса уже есть проект](errors.md#project/PROJECT_OWN_POLIS_BUSY)<br>← Проверяет правило: [Сменить вид полиса](changePolisKind.md), [Завести проект](createProject.md), [Дать цели свой полис](giveOwnPolis.md) |
| <a id="ownPolisHere"></a>Свой полис стоит там же, где проект `polis/projects/project/ownPolisHere` | Он стоит прямо внутри полиса, где стоит дело. |  | → Отказывает ошибкой: [Полис проекта стоит не здесь](errors.md#project/PROJECT_OWN_POLIS_WRONG_PLACE)<br>← Проверяет правило: [Завести проект](createProject.md), [Дать цели свой полис](giveOwnPolis.md) |
| <a id="ownPolisIsProject"></a>Свой полис — полис-проект `polis/projects/project/ownPolisIsProject` | Подразделение и компания своим полисом проекта не бывают. |  | → Отказывает ошибкой: [Это не полис-проект](errors.md#project/PROJECT_OWN_POLIS_WRONG_KIND)<br>← Проверяет правило: [Завести проект](createProject.md), [Дать цели свой полис](giveOwnPolis.md) |
| <a id="reportGoalNotProject"></a>Названа цель, а не проект `polis/projects/project/reportGoalNotProject` | У проекта свой полис: отчёт о нём пишут туда. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Записать отчёт приложения](../reports/recordAppReport.md), [Записать отчёт приложения за неделю](../reports/recordAppWeek.md), [Написать отчёт о своей работе](../reports/writeReport.md) |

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
| `acceptorId` | string (uuid) | нет | Кто принимает, возвращает и закрывает выполненным; нет — любой организатор управляющего полиса, а у вложенной — принимающий внешней, не назван и там — её руководитель |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |
| `firstDue` | string (date) | нет | Первый названный срок проекта: остаётся, даже когда срок сняли; нет — не называли |
| `dueMoves` | integer | да | Переносы срока проекта; назвать впервые — не перенос |
| `state` | "open" \| "completed" \| "stopped" | да | Состояние проекта: открыт, выполнен, остановлен; отменён — остановлен с признаком cancelled, полис стал другого вида — с became |
| `closed` | object (поля — в Def, отпечаток 6395) | нет | Кто и когда закрыл; нет — открыт |
| `stages` | object[] (поля — в Def, отпечаток 7d94) | нет | Прежний план по стадиям; нет или пусто — его не было |
| `dropped` | object[] (поля — в Def, отпечаток 2a38) | нет | Стадии, ушедшие из прежнего плана; нет или пусто — таких не было |
| `stageDueMoves` | integer | нет | Нет — стадий не было |
| `addedAfterStart` | integer | нет | Нет — стадий не было |
| `lastRecord` | integer | да | Номер последней записи в истории |
| `nested` | object (поля — в Def, отпечаток ef29) | нет | Место внутри другой цели и ход; нет — верхняя |

Незнакомые поля — отказ.
