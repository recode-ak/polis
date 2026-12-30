<!-- dmg-core docs gen — не править -->

# Отменить задачу

Вид: UC (`useCase`) · id: `polis/projects/cancelTask` · открыт человеку

Закрывает задачу, которая больше не нужна, и говорит почему. Отменяет автор, пока он член полиса, или любой организатор. Закрытая не открывается: повтор ответит TASK_CLOSED. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/task/uc/cancel-task.uc.ts`, `backend/projects/src/task/uc/cancel-task.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин или агент](../polis/polis.md#sentByOwnerOrAgent), [Агент ведёт только задачи без людей](project.md#agentTask)
- → Публикует: [Задача отменена](events.md#task/cancelled), [Задача закрыта](events.md#task/settled)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Задача закрыта](errors.md#task/TASK_CLOSED), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canCancel` — Автор или организатор полиса: `isAuthor` — Автор, пока он член полиса или `isOrganizer` — Организатор полиса; отказ: «Отменить задачу может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask; исполнитель вместо отмены отказывается — declineTask.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
