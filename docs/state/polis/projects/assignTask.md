<!-- dmg-core docs gen — не править -->

# Поручить задачу другим

Вид: UC (`useCase`) · id: `polis/projects/assignTask` · открыт человеку

Меняет, кому делать открытую задачу, и говорит почему: assigneeId — назначает исполнителя; personIds — называет новый список, и задача снова ждёт, кто возьмёт. Прежние люди сняты, и тот, кто уже взял, даже если он есть в новом списке; прежние отказы забыты и остаются в истории. Меняет автор, пока он член полиса, или любой организатор; назвать можно члена полиса, его участника и себя. Те же люди — TASK_NOTHING_CHANGED: повтор не снимет взявшего, пока никто из списка не отказался. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/task/uc/assign-task.uc.ts`, `backend/projects/src/task/uc/assign-task.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson), [Названные — члены или участники полиса](task.md#assigneeIsHere)
- → Публикует: [Задачу поручили заново](events.md#task/assigned), [Задача досталась человеку](events.md#task/opened)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Задача закрыта](errors.md#task/TASK_CLOSED), [Ничего не изменилось](errors.md#task/TASK_NOTHING_CHANGED), [Задачи нет](errors.md#task/TASK_NOT_FOUND), [Задача приложения](errors.md#task/TASK_OF_APP), [Человека нет в полисе](errors.md#task/TASK_PERSON_NOT_HERE)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canAssign` — Автор или организатор полиса: `isAuthor` — Автор, пока он член полиса или `isOrganizer` — Организатор полиса; отказ: «Поручить задачу другим может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask, кто организатор — getPolis; исполнитель вместо этого отказывается — declineTask.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
| `assigneeId` | string (uuid) | нет | Кого назначить исполнителем; нет — назван personIds |
| `personIds` | string (uuid)[] | нет | Список вместо исполнителя: задача ждёт, кто из них возьмёт; повторы и порядок ничего не значат; нет — назван assigneeId |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
