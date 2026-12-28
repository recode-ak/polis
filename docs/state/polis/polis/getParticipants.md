<!-- dmg-core docs gen — не править -->

# Участники полиса

Вид: UC (`useCase`) · id: `polis/polis/getParticipants` · открыт человеку

Все участники полиса, и ушедшие, в порядке первого прихода: периоды с днями и причинами, как пришёл и как закончил, итог с днём и автором. Последний период без `gone` — человек участник сейчас. Прежние итоги и кто записал каждую перемену — в истории полиса. Членов здесь нет, кроме тех, кто был участником раньше.

Код: `platform/domain/src/polis/polis/uc/get-participants.uc.ts`, `backend/polis/src/polis/uc/get-participants.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Полиса нет](errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [Полис](polis.md)
- ← Вызывает UC: [Принять вложенную цель](../projects/acceptGoal.md), [Принять стадию](../projects/acceptStage.md), [Назвать, сменить или снять принимающего](../projects/assignAcceptor.md), [Поручить задачу другим](../projects/assignTask.md), [Закрыть проект выполненным](../projects/completeProject.md), [Выполнить задачу](../projects/completeTask.md), [Поставить задачу](../projects/createTask.md), [Отказаться от задачи](../projects/declineTask.md), [«Текущие» полиса](../projects/getCurrent.md), [Проект](../projects/getProject.md), [Задача](../projects/getTask.md), [Дать цели свой полис](../projects/giveOwnPolis.md), [Что человек поручил](../projects/listAuthoredTasks.md), [Вложенные цели, что ждут людей](../projects/listAwaitingGoals.md), [Вложенные цели](../projects/listNestedGoals.md), [Задачи полиса](../projects/listTasks.md), [Вернуть вложенную цель](../projects/returnGoal.md), [Вернуть стадию](../projects/returnStage.md), [Взять задачу](../projects/takeTask.md), [Передать цель](../projects/transferProject.md), [Написать отчёт о своей работе](../reports/writeReport.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `participants` | object[] (поля — в Def, отпечаток dabc) | да | Участники, и ушедшие; пусто — никого не было |
