<!-- dmg-core docs gen — не править -->

# Взять в организаторы

Вид: UC (`useCase`) · id: `polis/polis/addOrganizer` · открыт человеку

Берёт члена компании с голосом в организаторы: он ведёт компанию наравне с руководителем — людей, тексты, проекты — и может сменить самого руководителя. Члену без голоса сначала дают голос. Действует со дня записи. Основание, день и автор видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/add-organizer.uc.ts`, `backend/polis/src/polis/uc/add-organizer.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Взят в организаторы](events.md#polis/organizerAdded)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не член компании](errors.md#polis/POLIS_NOT_MEMBER), [Уже организатор](errors.md#polis/POLIS_ORGANIZER_ALREADY), [Организатору нужен голос](errors.md#polis/POLIS_ORGANIZER_NEEDS_VOICE), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `personId` | string (uuid) | да | Идентификатор человека, о котором запись |
| `basis` | string | да | Основание |

Незнакомые поля — отказ.

### `output`

_Полей нет._
