<!-- dmg-core docs gen — не править -->

# Назвать итог

Вид: UC (`useCase`) · id: `polis/polis/setOutcome` · открыт человеку

Чем участие кончилось — словами приложения. Итог у человека один: новый встаёт вместо прежнего, прежний остаётся в истории с днём и автором. Назвать можно и ушедшему; участия итог не заканчивает. Причина — по желанию.

Код: `platform/domain/src/polis/polis/uc/set-outcome.uc.ts`, `backend/polis/src/polis/uc/set-outcome.uc.ts`

## Связи

- → Публикует: [Итог назван](events.md#polis/outcomeSet)
- → Отказывает ошибкой: [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не участник](errors.md#polis/POLIS_NOT_PARTICIPANT), [Итог уже такой](errors.md#polis/POLIS_OUTCOME_SAME)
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
| `outcome` | string | да | Итог участника |
| `basis` | string | нет | Основание |

Незнакомые поля — отказ.

### `output`

_Полей нет._
