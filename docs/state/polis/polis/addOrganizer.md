<!-- dmg-core docs gen — не править -->

# Взять в организаторы

Вид: UC (`useCase`) · id: `polis/polis/addOrganizer` · открыт человеку

Берёт члена компании, и без голоса, в организаторы: он ведёт компанию наравне с руководителем — людей, тексты, проекты — и может сменить самого руководителя. Действует со дня записи. Основание, день и автор видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/add-organizer.uc.ts`, `backend/polis/src/polis/uc/add-organizer.uc.ts`

## Связи

- → Публикует: [Взят в организаторы](events.md#polis/organizerAdded)
- → Отказывает ошибкой: [Компании нет](errors.md#polis/POLIS_NOT_FOUND), [Не член компании](errors.md#polis/POLIS_NOT_MEMBER), [Уже организатор](errors.md#polis/POLIS_ORGANIZER_ALREADY)
- → Работает с агрегатом: [Компания](polis.md)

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
