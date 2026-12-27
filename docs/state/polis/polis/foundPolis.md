<!-- dmg-core docs gen — не править -->

# Завести полис внутри

Вид: UC (`useCase`) · id: `polis/polis/foundPolis` · открыт человеку

Заводит полис внутри другого: проект — внутри любого, подразделение — внутри компании или подразделения, компанию — только внутри компании. Заводит организатор родителя; закрытый полис новых не берёт. Руководитель — кого назвали: он организатор и член с голосом; другие названные организаторы — тоже члены с голосом. Вызывающий сам собой в новый полис не входит, и прав в нём родитель не даёт: понадобятся — его организатор входит сам, enterPolis. Родитель потом не меняется, а вид — только из проекта и подразделения: changePolisKind. Можно сразу назвать приложение-хозяина — имя из listApps; не назвали — его нет, от родителя он не переходит. Id можно дать свой: тогда повтор после обрыва ответит POLIS_ID_TAKEN, а второго полиса не появится. Полис завели раньше и теперь переносят — happened, от хозяина родителя. Имена, описание, даты и основания видны всем и остаются в истории. Сервис людей не ответил, а раньше polis кого-то из названных не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.

Код: `platform/domain/src/polis/polis/uc/found-polis.uc.ts`, `backend/polis/src/polis/uc/found-polis.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Проверяет правило: [Id свободен](polis.md#idFree), [Имя свободно](polis.md#nameFree), [День события называет хозяин](polis.md#ownerNamed), [Полис открыт](polis.md#parentOpen), [Человека знает сервис людей](polis.md#personKnown), [Место подходит виду](polis.md#placeAllowed), [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Человек принят](events.md#polis/accepted), [Описание записано](events.md#polis/described), [Взят в организаторы](events.md#polis/organizerAdded), [Полис заведён](events.md#polis/registered)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Id занят](errors.md#polis/POLIS_ID_TAKEN), [Имя занято](errors.md#polis/POLIS_NAME_TAKEN), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Хозяин полиса не назван](errors.md#polis/POLIS_OWNER_APP_ABSENT), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN), [Здесь такому полису не место](errors.md#polis/POLIS_PLACE_FORBIDDEN)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор полиса; отказ: «Это может только организатор этого полиса.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | нет | Id нового полиса от приложения; нет — даст сервер |
| `parentId` | string (uuid) | да | Идентификатор полиса, внутри которого заводят |
| `kind` | "project" \| "department" \| "company" | да | Вид полиса: проект-полис, подразделение, компания |
| `name` | string | да | Имя компании |
| `description` | string | нет | Описание компании |
| `basis` | string | да | Основание |
| `leaderId` | string (uuid) | да | Идентификатор руководителя |
| `organizerIds` | string (uuid)[] | нет | Другие организаторы, сразу с голосом; повтор и сам руководитель — не в счёт |
| `ownerApp` | "polis" \| "open-users" \| "open-school" \| "u7-dev" | нет | Приложение, которое ведёт полис; нет — не назван |
| `happened` | object (поля — в Def, отпечаток eeec) | нет | Прошлое переносят: когда это случилось; называет только приложение-хозяин |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
