<!-- dmg-core docs gen — не править -->

# Выполнить задачу

Вид: UC (`useCase`) · id: `polis/projects/completeTask` · открыт человеку

Закрывает задачу выполненной. Это делает сам исполнитель, пока он член полиса или его участник, или любой организатор — и когда исполнитель ушёл; кто отметил, видно, исполнитель остаётся прежним. Ту, что ждёт, кто возьмёт, отмечает только организатор, и исполнителя у неё так и не будет: важно, кто делал, — сначала takeTask или assignTask. Проверять и принимать задачу никому не нужно. Закрытая не открывается: повтор ответит TASK_CLOSED.

Код: `platform/domain/src/projects/task/uc/complete-task.uc.ts`, `backend/projects/src/task/uc/complete-task.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner)
- → Публикует: [Задача выполнена](events.md#task/completed), [Задача закрыта](events.md#task/settled)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Задача закрыта](errors.md#task/TASK_CLOSED), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canComplete` — Исполнитель или организатор полиса: `isAssignee` — Исполнитель, пока он член или участник полиса или `isOrganizer` — Организатор полиса; отказ: «Отметить задачу выполненной может только её исполнитель, пока он член полиса или его участник, или организатор полиса; человек из списка сначала берёт её — takeTask. Кто исполнитель, скажет getTask, кто организатор — getPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |

Незнакомые поля — отказ.

### `output`

_Полей нет._
