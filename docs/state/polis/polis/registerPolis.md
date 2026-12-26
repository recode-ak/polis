<!-- dmg-core docs gen — не править -->

# Зарегистрировать компанию

Вид: UC (`useCase`) · id: `polis/polis/registerPolis` · открыт человеку

Заводит компанию, что стоит сама. Руководитель — кого назвали: он организатор и член с голосом; другие названные организаторы — тоже члены с голосом. Вызывающий сам собой в компанию не входит: хочет вести её — называет себя. Руководителя организаторы могут сменить. Можно сразу назвать приложение-хозяина — имя из listApps; не назвали — его нет. Имена, описание, даты и основания видны всем и остаются в истории. Сервис людей не ответил, а раньше polis кого-то из названных не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.

Код: `platform/domain/src/polis/polis/uc/register-polis.uc.ts`, `backend/polis/src/polis/uc/register-polis.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Проверяет правило: [Имя свободно](polis.md#nameFree), [Человека знает сервис людей](polis.md#personKnown)
- → Публикует: [Человек принят](events.md#polis/accepted), [Описание записано](events.md#polis/described), [Взят в организаторы](events.md#polis/organizerAdded), [Полис заведён](events.md#polis/registered)
- → Отказывает ошибкой: [Имя занято](errors.md#polis/POLIS_NAME_TAKEN), [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `name` | string | да | Имя компании |
| `description` | string | нет | Описание компании |
| `basis` | string | да | Основание |
| `leaderId` | string (uuid) | да | Идентификатор руководителя |
| `organizerIds` | string (uuid)[] | нет | Другие организаторы, сразу с голосом; повтор и сам руководитель — не в счёт |
| `ownerApp` | "polis" \| "open-users" \| "open-school" \| "u7-dev" | нет | Приложение, которое ведёт полис; нет — не назван |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
