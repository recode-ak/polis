<!-- dmg-core docs gen — не править -->

# Взять задачу

Вид: UC (`useCase`) · id: `polis/projects/takeTask` · открыт человеку

Человек из списка берёт задачу, которая ждёт, и становится её исполнителем. Берёт только тот, кого она называет, пока он член полиса или его участник: ни автор, ни организатор вне списка — нет, им — assignTask. Взял другой — TASK_TAKEN, и повтор своего взятия ответит им же, с собственным id. Отказался раньше — TASK_ALREADY_DECLINED. Передумал — declineTask: задача вернётся остальным из списка.

Код: `platform/domain/src/projects/task/uc/take-task.uc.ts`, `backend/projects/src/task/uc/take-task.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson)
- → Публикует: [Задачу взяли](events.md#task/taken)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [От задачи уже отказался](errors.md#task/TASK_ALREADY_DECLINED), [Задача закрыта](errors.md#task/TASK_CLOSED), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP), [Задачу уже делают](errors.md#task/TASK_TAKEN)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canTake` — Названный в задаче, пока он член или участник полиса; отказ: «Взять задачу может только тот, кого она называет, пока он член полиса или его участник: ни автор, ни организатор вне списка — нет. Кого называет, скажет getTask; назвать другого может автор или организатор — assignTask.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |

Незнакомые поля — отказ.

### `output`

_Полей нет._
