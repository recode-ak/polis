<!-- dmg-core docs gen — не править -->

# Отказаться от задачи

Вид: UC (`useCase`) · id: `polis/projects/declineTask` · открыт человеку

Исполнитель или человек из списка отказывается и говорит почему. Остался в списке кто-то ещё — задача ждёт его, и когда отказался уже взявший; никого — она закрыта, declined, и нужна всё ещё — поставь новую. Сам он вернуться к ней не может. Отказывается он, пока он член полиса или его участник; больше никто — организатор отменяет, cancelTask, или поручает другим, assignTask. Повтор ответит TASK_ALREADY_DECLINED, а у закрытой — TASK_CLOSED; задачу взял другой — TASK_TAKEN: отказываться уже не нужно. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/task/uc/decline-task.uc.ts`, `backend/projects/src/task/uc/decline-task.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson)
- → Публикует: [От задачи отказались](events.md#task/declined), [От поручения отказался один из списка](events.md#task/refused), [Задача закрыта](events.md#task/settled)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [От задачи уже отказался](errors.md#task/TASK_ALREADY_DECLINED), [Задача закрыта](errors.md#task/TASK_CLOSED), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP), [Задачу уже делают](errors.md#task/TASK_TAKEN)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canDecline` — Названный в задаче, пока он член или участник полиса; отказ: «Отказаться от задачи может только её исполнитель или человек из её списка, пока он член полиса или его участник. Кто это, скажет getTask; ненужную отменяет автор или организатор — cancelTask.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
