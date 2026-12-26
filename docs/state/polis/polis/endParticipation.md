<!-- dmg-core docs gen — не править -->

# Прекратить участие

Вид: UC (`useCase`) · id: `polis/polis/endParticipation` · открыт человеку

Заканчивает период участника с причиной; итог остаётся. Добавить снова можно, это новый период. Причина, день и автор видны всем и остаются в истории. Человека за вызовом нет — это может приложение, которое ведёт полис; автор записи — оно.

Код: `platform/domain/src/polis/polis/uc/end-participation.uc.ts`, `backend/polis/src/polis/uc/end-participation.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Участие прекращено](events.md#polis/participationEnded)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не участник](errors.md#polis/POLIS_NOT_PARTICIPANT), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [Этот период уже закончен](errors.md#polis/POLIS_PERIOD_ENDED), [Периода нет](errors.md#polis/POLIS_PERIOD_NOT_FOUND)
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
| `periodId` | string (uuid) | нет | Какой период закончить: запоздавший повтор не тронет новый; нет — тот, что идёт |
| `basis` | string | да | Основание |

Незнакомые поля — отказ.

### `output`

_Полей нет._
