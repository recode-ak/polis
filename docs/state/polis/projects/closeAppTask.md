<!-- dmg-core docs gen — не править -->

# Закрыть задачу приложения

Вид: UC (`useCase`) · id: `polis/projects/closeAppTask` · открыт человеку

Приложение закрывает свою открытую задачу по kind и key и говорит, чем она кончилась. Имя приложения берётся из подписи: чужую задачу с теми же kind и key это не заденет. Полис мог закрыться или перейти к другому приложению — открывшее закрывает всё равно. Такой открытой нет — closed: false, и это не ошибка: её закрыли раньше, и повтор безопасен. Закрытая не открывается.

Код: `platform/domain/src/projects/task/uc/close-app-task.uc.ts`, `backend/projects/src/task/uc/close-app-task.uc.ts`

## Связи

- → Публикует: [Приложение закрыло задачу](events.md#task/appClosed), [Задача закрыта](events.md#task/settled)
- → Работает с агрегатом: [Задача](task.md)
- ← Вызывает UC: [Закончить круги](../questionnaires/index.md#closeDueRounds), [Закрыть круг](../questionnaires/closeRound.md), [Закончить ответ](../questionnaires/finishAnswer.md), [Открыть круг](../questionnaires/openRound.md)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `kind` | string | да | Вид задачи; какие бывают, решает приложение |
| `key` | string | да | Ключ задачи: среди открытых этого вида он один |
| `outcome` | "done" \| "declined" \| "expired" \| "cancelled" | да | Чем кончилась: сделана, отказали, истекла, больше не нужна |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `closed` | boolean | да | Закрыта сейчас; false — такой открытой не было |
