<!-- dmg-core docs gen — не править -->

# Вывести из организаторов

Вид: UC (`useCase`) · id: `polis/polis/removeOrganizer` · открыт человеку

Выводит человека из организаторов, можно и себя; членом и с голосом он остаётся, взять снова можно. Руководителя не вывести: сначала передают руководство. Основание, день и автор видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/remove-organizer.uc.ts`, `backend/polis/src/polis/uc/remove-organizer.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Выведен из организаторов](events.md#polis/organizerRemoved)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Руководителя нельзя исключить, лишить голоса или вывести из организаторов](errors.md#polis/POLIS_LEADER_PROTECTED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не организатор](errors.md#polis/POLIS_ORGANIZER_ABSENT), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)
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
