<!-- dmg-core docs gen — не править -->

# Список компаний

Вид: UC (`useCase`) · id: `polis/polis/listPolises` · открыт человеку

Все компании в порядке регистрации: имя, день регистрации, руководитель, сколько членов с голосом и без.

Код: `platform/domain/src/polis/polis/uc/list-polises.uc.ts`, `backend/polis/src/polis/uc/list-polises.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Работает с агрегатом: [Компания](polis.md)
- ← Вызывает UC: [Открытые проекты](../projects/listOpenProjects.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

_Полей нет._

Незнакомые поля — отказ.

### `output`

Массив:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя компании |
| `since` | integer | да | Время регистрации |
| `leader` | object (поля — в Def, отпечаток 9a36) | да | Человек |
| `withVoice` | integer | да | Сколько членов с голосом |
| `withoutVoice` | integer | да | Сколько членов без голоса |
