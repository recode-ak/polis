<!-- dmg-core docs gen — не править -->

# Сделать задачу целью

Вид: UC (`useCase`) · id: `polis/projects/turnIntoGoal` · открыт человеку

Поручение выросло: из открытой задачи в «Текущих», и ждущей, делает цель в «Текущих» того же полиса. Делает организатор: он заводит цели; автор задачи без этого права её отменяет или просит организатора. Задача закрывается, became, и её projectId — id цели; исполнитель и список остаются в ней. Имя не названо — текст задачи, срок не назван — срок задачи. Имена дел в полисе не повторяются, и закрытых: занято — отказ, задача открыта, назови другое. Сначала записывается задача, потом цель; оборвалось между ними — getTask называет id, getProject отвечает PROJECT_NOT_FOUND, а повтор, и с другим name, пока полис открыт, заводит цель с этим же id. Цель уже есть — повтор отвечает TASK_CLOSED с её projectId, второй цели не появляется. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/task/uc/turn-into-goal.uc.ts`, `backend/projects/src/task/uc/turn-into-goal.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Полис открыт](../polis/polis.md#polisOpen), [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson), [Руководитель проекта — член полиса](project.md#managerIsMember), [Имя свободно в полисе](project.md#nameFree), [Целью ещё не стала](task.md#canGrow), [Задача в «Текущих»](task.md#notInGoal)
- → Публикует: [Проект заведён](events.md#project/created), [Задача стала целью](events.md#task/became), [Задача закрыта](events.md#task/settled)
- → Отказывает ошибкой: [Полис закрыт](../polis/errors.md#polis/POLIS_CLOSED), [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN), [Задача закрыта](errors.md#task/TASK_CLOSED), [Задача лежит в цели](errors.md#task/TASK_INSIDE_GOAL), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | нет | Имя цели; нет — текст задачи |
| `result` | string | да | Результат проекта |
| `managerId` | string (uuid) | да | Идентификатор руководителя проекта |
| `due` | string (date) \| null | нет | Срок цели; нет — срок задачи, null — без срока |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
