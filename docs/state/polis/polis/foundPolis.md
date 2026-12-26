<!-- dmg-core docs gen — не править -->

# Завести полис внутри

Вид: UC (`useCase`) · id: `polis/polis/foundPolis` · открыт человеку

Заводит полис внутри другого: проект или отдел — внутри любого, компанию — только внутри компании. Заводит организатор родителя. Руководитель — кого назвали: он организатор и член с голосом; другие названные организаторы — тоже члены с голосом. Вызывающий сам собой в новый полис не входит, и прав в нём родитель не даёт. Вид и родитель потом не меняются. Имена, описание, даты и основания видны всем и остаются в истории. Сервис людей не ответил, а раньше polis кого-то из названных не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.

Код: `platform/domain/src/polis/polis/uc/found-polis.uc.ts`, `backend/polis/src/polis/uc/found-polis.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Проверяет правило: [Имя свободно](polis.md#nameFree), [Человека знает сервис людей](polis.md#personKnown), [Место подходит виду](polis.md#placeAllowed)
- → Публикует: [Человек принят](events.md#polis/accepted), [Описание записано](events.md#polis/described), [Взят в организаторы](events.md#polis/organizerAdded), [Полис заведён](events.md#polis/registered)
- → Отказывает ошибкой: [Имя занято](errors.md#polis/POLIS_NAME_TAKEN), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN), [Здесь такой полис не заводится](errors.md#polis/POLIS_PLACE_FORBIDDEN)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `parentId` | string (uuid) | да | Идентификатор полиса, внутри которого заводят |
| `kind` | "project" \| "department" \| "company" | да | Вид полиса: проект-полис, отдел-полис, компания |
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
