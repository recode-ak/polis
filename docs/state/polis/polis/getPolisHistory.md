<!-- dmg-core docs gen — не править -->

# История компании

Вид: UC (`useCase`) · id: `polis/polis/getPolisHistory` · открыт человеку

Записи компании по порядку: что, когда, о ком, кто записал и какими словами; у исправленного основания — и прежние слова. Назван человек — только записи о нём. Исправляет основание только автор записи. Выход и исключение снимают и голос.

Код: `platform/domain/src/polis/polis/uc/get-polis-history.uc.ts`, `backend/polis/src/polis/uc/get-polis-history.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Компании нет](errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [Компания](polis.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `personId` | string (uuid) | нет | Идентификатор человека, о котором запись |

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `records` | object[] (поля — в Def) | да | Записи по порядку |
