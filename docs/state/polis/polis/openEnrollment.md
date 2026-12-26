<!-- dmg-core docs gen — не править -->

# Открыть набор

Вид: UC (`useCase`) · id: `polis/polis/openEnrollment` · открыт человеку

Пока набор открыт, любой человек вступает в участники сам. У нового полиса набор закрыт. Видно всем и остаётся в истории.

Код: `platform/domain/src/polis/polis/uc/open-enrollment.uc.ts`, `backend/polis/src/polis/uc/open-enrollment.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Набор открыт](events.md#polis/enrollmentOpened)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Набор уже открыт](errors.md#polis/POLIS_ENROLLMENT_OPEN), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)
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
