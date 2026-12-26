<!-- dmg-core docs gen — не править -->

# Проект

Вид: Агрегат (`aggregate`) · id: `polis/projects/project`

Дело компании как сейчас: результат, кто ведёт, стадии и их приёмка, ушедшие из плана, чем закончено. Каждая перемена — ещё и событие: из них — история. Ни проект, ни стадия не удаляются.

Код: `platform/domain/src/projects/project/project.ar.ts`

## Связи

- ← Работает с агрегатом: [Принять стадию](acceptStage.md), [Добавить стадию](addStage.md), [Сменить руководителя цели](assignManager.md), [Изменить проект](changeProject.md), [Изменить стадию](changeStage.md), [Закрыть проект выполненным](completeProject.md), [Исправить свои слова](correctWords.md), [Завести проект](createProject.md), [Проект](getProject.md), [Открытые проекты](listOpenProjects.md), [Проекты компании](listProjects.md), [Перенести срок стадии](moveStageDue.md), [Убрать стадию](removeStage.md), [Вернуть стадию](returnStage.md), [Разделить стадию](splitStage.md), [Начать стадию](startStage.md), [Остановить проект](stopProject.md), [Сдать стадию](submitStage.md), [Передать цель](transferProject.md)

## Состав

| Вид | Узлов |
|---|---|
| Доменное правило | 7 |
| [Событие](events.md) | 15 |
| [Ошибка](errors.md) | 17 |

## Доменное правило

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="idFree"></a>Id свободен `polis/projects/project/idFree` | С названным id ещё нет ни проекта, ни полиса: история ищет по одному id. |  | → Отказывает ошибкой: [Id занят](errors.md#project/PROJECT_ID_TAKEN)<br>← Проверяет правило: [Завести проект](createProject.md) |
| <a id="managerIsMember"></a>Руководитель проекта — член компании `polis/projects/project/managerIsMember` | Вести цель может любой член компании, с голосом или без; посторонний — нет. |  | → Отказывает ошибкой: [Вести проект может только член компании](errors.md#project/PROJECT_MANAGER_NOT_MEMBER)<br>← Проверяет правило: [Сменить руководителя цели](assignManager.md), [Завести проект](createProject.md), [Передать цель](transferProject.md) |
| <a id="nameFree"></a>Имя свободно в компании `polis/projects/project/nameFree` | Имени нет и не было ни у одного другого проекта этой компании, и у закрытого; регистр и лишние пробелы не в счёт. У проектов других компаний имя может быть таким же. |  | → Отказывает ошибкой: [Имя занято](errors.md#project/PROJECT_NAME_TAKEN)<br>← Проверяет правило: [Изменить проект](changeProject.md), [Завести проект](createProject.md), [Передать цель](transferProject.md) |
| <a id="noOwnPolis"></a>Это цель `polis/projects/project/noOwnPolis` | Руководителя меняют и другому полису передают только цель: проектом со своим полисом руководит тот, кто ведёт этот полис, и стоит он там же, где полис. |  | → Отказывает ошибкой: [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS)<br>← Проверяет правило: [Сменить руководителя цели](assignManager.md), [Передать цель](transferProject.md) |
| <a id="ownPolisFree"></a>У своего полиса ещё нет проекта `polis/projects/project/ownPolisFree` | Один полис — один проект, и закрытый проект полис занимает. |  | → Отказывает ошибкой: [У полиса уже есть проект](errors.md#project/PROJECT_OWN_POLIS_BUSY)<br>← Проверяет правило: [Завести проект](createProject.md) |
| <a id="ownPolisHere"></a>Свой полис стоит там же, где проект `polis/projects/project/ownPolisHere` | Он стоит прямо внутри полиса, где заводят проект. |  | → Отказывает ошибкой: [Полис проекта стоит не здесь](errors.md#project/PROJECT_OWN_POLIS_WRONG_PLACE)<br>← Проверяет правило: [Завести проект](createProject.md) |
| <a id="ownPolisIsProject"></a>Свой полис — полис-проект `polis/projects/project/ownPolisIsProject` | Подразделение и компания своим полисом проекта не бывают. |  | → Отказывает ошибкой: [Это не полис-проект](errors.md#project/PROJECT_OWN_POLIS_WRONG_KIND)<br>← Проверяет правило: [Завести проект](createProject.md) |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `polisId` | string (uuid) | да | Идентификатор компании |
| `ownPolisId` | string (uuid) | нет | Свой полис проекта: руководит проектом тот, кто ведёт этот полис; нет — это цель, её ведёт названный человек |
| `name` | string | да | Имя проекта |
| `formerNames` | string[] | да | Прежние имена, от старого к новому: другой проект компании их не возьмёт |
| `result` | string | да | Результат проекта |
| `resultChangedAt` | integer | нет | Когда правили результат; нет — тот же, что при заведении |
| `customer` | string | нет | Заказчик, как его назвали; нет — проект для себя |
| `managerId` | string (uuid) | нет | Кто ведёт цель; у проекта со своим полисом поля нет: его ведёт руководитель полиса |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |
| `firstDue` | string (date) | нет | Первый названный срок проекта: остаётся, даже когда срок сняли; нет — не называли |
| `dueMoves` | integer | да | Переносы срока проекта; назвать впервые — не перенос |
| `state` | "open" \| "completed" \| "stopped" | да | Состояние проекта: открыт, выполнен, остановлен |
| `closed` | object (поля — в Def, отпечаток cf25) | нет | Кто и когда закрыл; нет — открыт |
| `stages` | object[] (поля — в Def, отпечаток 8dd5) | да | План: стадии в том порядке, в котором их делают |
| `dropped` | object[] (поля — в Def, отпечаток e395) | да | Убранные и разделённые стадии, в порядке ухода из плана |
| `stageDueMoves` | integer | да | Переносы срока у всех стадий, и у ушедших |
| `addedAfterStart` | integer | да | Сколько стадий добавили после начала первой; части разделённых не в счёт |
| `lastRecord` | integer | да | Номер последней записи в истории |

Незнакомые поля — отказ.
