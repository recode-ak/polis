<!-- dmg-core docs gen — не править -->

# Зарегистрировать компанию

Вид: UC (`useCase`) · id: `polis/polis/registerPolis` · открыт человеку

Заводит компанию: вызывающий становится руководителем и членом с голосом. Имена, даты и основания видны всем и остаются в истории. Описание тоже видно всем, но прежнего в истории не остаётся.

Код: `platform/domain/src/polis/polis/uc/register-polis.uc.ts`, `backend/polis/src/polis/uc/register-polis.uc.ts`

## Связи

- → Вызывает UC: [Имена людей](../users/getPeople.md)
- → Проверяет правило: [Имя свободно](polis.md#nameFree), [Человек есть в справочнике](polis.md#personKnown)
- → Публикует: [Компания зарегистрирована](events.md#polis/registered)
- → Отказывает ошибкой: [Имя занято](errors.md#polis/POLIS_NAME_TAKEN), [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN)
- → Работает с агрегатом: [Компания](polis.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `name` | string | да | Имя компании |
| `description` | string | нет | Описание компании |

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
