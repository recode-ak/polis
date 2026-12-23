<!-- dmg-core docs gen — не править -->

# Зарегистрировать компанию

Вид: UC (`useCase`) · id: `polis/polis/registerPolis` · открыт человеку

Заводит компанию: вызывающий становится руководителем и членом с голосом. Имена, описание, даты и основания видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/register-polis.uc.ts`, `backend/polis/src/polis/uc/register-polis.uc.ts`

## Связи

- → Проверяет правило: [Имя свободно](polis.md#nameFree)
- → Публикует: [Компания зарегистрирована](events.md#polis/registered)
- → Отказывает ошибкой: [Имя занято](errors.md#polis/POLIS_NAME_TAKEN)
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

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
