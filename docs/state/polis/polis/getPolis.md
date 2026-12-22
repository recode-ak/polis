<!-- dmg-core docs gen — не править -->

# Компания

Вид: UC (`useCase`) · id: `polis/polis/getPolis` · открыт человеку

Компания сейчас: руководитель, путь к голосу и день, с которого он действует, члены.

Код: `platform/domain/src/polis/polis/uc/get-polis.uc.ts`, `backend/polis/src/polis/uc/get-polis.uc.ts`

## Связи

- → Вызывает UC: [Имена людей](../users/getPeople.md)
- → Отказывает ошибкой: [Компании нет](errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [Компания](polis.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

Вариант 1:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |

Вариант 2:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `name` | string | да | Имя компании |

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя компании |
| `description` | string | нет | Описание компании |
| `since` | integer | да | Время регистрации |
| `leader` | object (поля — в Def) | да | Человек |
| `voicePath` | object (поля — в Def) | нет | Как здесь получают голос; нет — не записано |
| `members` | object[] (поля — в Def) | да | Члены компании |
