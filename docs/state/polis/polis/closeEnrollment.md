<!-- dmg-core docs gen — не править -->

# Закрыть набор

Вид: UC (`useCase`) · id: `polis/polis/closeEnrollment` · открыт человеку

Сами больше не вступают, добавляет организатор или приложение-хозяин; нынешние участники остаются. Видно всем и остаётся в истории.

Код: `platform/domain/src/polis/polis/uc/close-enrollment.uc.ts`, `backend/polis/src/polis/uc/close-enrollment.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Набор закрыт](events.md#polis/enrollmentClosed)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Набор закрыт](errors.md#polis/POLIS_ENROLLMENT_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |

Незнакомые поля — отказ.

### `output`

_Полей нет._
