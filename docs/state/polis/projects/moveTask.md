<!-- dmg-core docs gen — не править -->

# Переместить задачу

Вид: UC (`useCase`) · id: `polis/projects/moveTask` · открыт человеку

Перемещает открытую задачу в открытую цель того же полиса или в его «Текущие». Перемещает автор, пока он член полиса, или любой организатор. Id, люди и срок прежние, причины не нужно: откуда и куда — в истории. Она уже там — TASK_NOTHING_CHANGED. В другой полис задачу не перемещают.

Код: `platform/domain/src/projects/task/uc/move-task.uc.ts`, `backend/projects/src/task/uc/move-task.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Названа цель, а не проект](project.md#goalNotProject), [Цель открыта](project.md#goalOpen), [Цель стоит в полисе задачи](task.md#goalIsHere)
- → Публикует: [Задача перемещена](events.md#task/moved)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Задача закрыта](errors.md#task/TASK_CLOSED), [Цель стоит в другом полисе](errors.md#task/TASK_GOAL_ELSEWHERE), [Ничего не изменилось](errors.md#task/TASK_NOTHING_CHANGED), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canMove` — Автор или организатор полиса: `isAuthor` — Автор, пока он член полиса или `isOrganizer` — Организатор полиса; отказ: «Переместить задачу может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask, кто организатор — getPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
| `goalId` | string (uuid) \| null | да | Куда: цель того же полиса; null — в «Текущие» |

Незнакомые поля — отказ.

### `output`

_Полей нет._
