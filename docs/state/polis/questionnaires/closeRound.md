<!-- dmg-core docs gen — не править -->

# Закрыть круг

Вид: UC (`useCase`) · id: `polis/questionnaires/closeRound` · открыт человеку

Приложение закрывает свой круг раньше срока: повод отпал. Имя берётся из подписи; прочим — ACCESS_DENIED; человек за вызовом не мешает. Ответы закончивших видны всем, приложению уходит весть closed, задачи остальных polis снимает исходом cancelled. Причину увидят все: чужих тайн в ней не писать. Круг уже кончился, и по сроку тоже, — closed: false, прежний конец остаётся. SERVER_INTERNAL — исход неизвестен: повтори, повтор безопасен.

Код: `platform/domain/src/questionnaires/round/uc/close-round.uc.ts`, `backend/questionnaires/src/round/uc/close-round.uc.ts`

## Связи

- → Вызывает UC: [Закрыть задачу приложения](../projects/closeAppTask.md)
- → Публикует: [Круг закрыт](events.md#round/closed)
- → Отказывает ошибкой: [Круга нет](errors.md#round/ROUND_NOT_FOUND)
- → Работает с агрегатом: [Круг](round.md)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `roundId` | string (uuid) | да | Идентификатор круга |
| `reason` | string | да | Почему закрыло приложение |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `closed` | boolean | да | Закрыт сейчас; false — кончился раньше |
