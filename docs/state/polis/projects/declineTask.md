<!-- dmg-core docs gen — не править -->

# Отказаться от задачи

Вид: UC (`useCase`) · id: `polis/projects/declineTask` · открыт человеку

Исполнитель отказывается и говорит почему: задача закрыта, другому сама не переходит — нужна всё ещё, поставь новую. Отказывается он, пока он член полиса или его участник; больше никто — организатор отменяет, cancelTask. Повтор ответит TASK_CLOSED. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/task/uc/decline-task.uc.ts`, `backend/projects/src/task/uc/decline-task.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner)
- → Публикует: [От задачи отказались](events.md#task/declined)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Задача закрыта](errors.md#task/TASK_CLOSED), [Задачи нет](errors.md#task/TASK_NOT_FOUND)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canDecline` — Исполнитель, пока он член или участник полиса; отказ: «Отказаться от задачи может только её исполнитель, пока он член полиса или его участник. Кто исполнитель, скажет getTask; ненужную отменяет автор или организатор — cancelTask.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
