<!-- dmg-core docs gen — не править -->

# Уйти из участников

Вид: UC (`useCase`) · id: `polis/polis/leaveParticipation` · открыт человеку

Вызывающий уходит сам, согласие не нужно; причина — по желанию. Уходят из любого приложения, но день, если запись опоздала, — happened — принимают только от хозяина. Имя, дни и причина остаются в истории и видны всем, итог — тоже.

Код: `platform/domain/src/polis/polis/uc/leave-participation.uc.ts`, `backend/polis/src/polis/uc/leave-participation.uc.ts`

## Связи

- → Проверяет правило: [Опоздавший уход шлёт хозяин](polis.md#datedByOwner), [День события называет хозяин](polis.md#ownerNamed)
- → Публикует: [Ушёл из участников](events.md#polis/participantLeft)
- → Отказывает ошибкой: [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не участник](errors.md#polis/POLIS_NOT_PARTICIPANT), [Хозяин полиса не назван](errors.md#polis/POLIS_OWNER_APP_ABSENT), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [День раньше, чем можно](errors.md#polis/POLIS_PERIOD_DAY_EARLY), [Этот период уже закончен](errors.md#polis/POLIS_PERIOD_ENDED), [Периода нет](errors.md#polis/POLIS_PERIOD_NOT_FOUND)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `isPerson` — Любой человек, за себя; отказ: «Это человек делает сам за себя.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `periodId` | string (uuid) | нет | Какой период закончить: запоздавший повтор не тронет новый; нет — тот, что идёт |
| `basis` | string | нет | Основание |
| `happened` | object (поля — в Def, отпечаток 792c) | нет | Когда это случилось, если отправлено позже; называет только приложение-хозяин |

Незнакомые поля — отказ.

### `output`

_Полей нет._
