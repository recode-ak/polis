<!-- dmg-core docs gen — не править -->

# Исправить задачу

Вид: UC (`useCase`) · id: `polis/projects/changeTask` · открыт человеку

Меняет у открытой задачи, что сделать, и срок; чего не назвали, то прежнее, due: null — снять срок. Меняет автор, пока он член полиса, или любой организатор. Люди, цель и id прежние; причины не нужно: что было — в истории. Ничего нового — TASK_NOTHING_CHANGED. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/task/uc/change-task.uc.ts`, `backend/projects/src/task/uc/change-task.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин или агент](../polis/polis.md#sentByOwnerOrAgent), [Агент ведёт только задачи без людей](project.md#agentTask)
- → Публикует: [Задача исправлена](events.md#task/changed)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Задача закрыта](errors.md#task/TASK_CLOSED), [Ничего не изменилось](errors.md#task/TASK_NOTHING_CHANGED), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canChange` — Автор или организатор полиса: `isAuthor` — Автор, пока он член полиса или `isOrganizer` — Организатор полиса; отказ: «Исправить задачу может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask, кто организатор — getPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
| `text` | string | нет | Что сделать, одной строкой; нет — прежнее |
| `due` | string (date) \| null | нет | Новый срок, день в виде ГГГГ-ММ-ДД; null — снять срок; нет — прежний |

Незнакомые поля — отказ.

### `output`

_Полей нет._
