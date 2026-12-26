<!-- dmg-core docs gen — не править -->

# Вступить в участники

Вид: UC (`useCase`) · id: `polis/polis/joinPolis` · открыт человеку

Вызывающий сам становится участником: без голоса и прав организатора, членом — нет. Набор должен быть открыт. Ушедший вступает снова, это новый период. Вступил раньше, а запись опоздала — happened. Имя и день видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/join-polis.uc.ts`, `backend/polis/src/polis/uc/join-polis.uc.ts`

## Связи

- → Проверяет правило: [День события называет хозяин](polis.md#ownerNamed), [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Вступил в участники](events.md#polis/participantJoined)
- → Отказывает ошибкой: [Уже член компании](errors.md#polis/POLIS_ALREADY_MEMBER), [Уже участник](errors.md#polis/POLIS_ALREADY_PARTICIPANT), [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Набор закрыт](errors.md#polis/POLIS_ENROLLMENT_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Хозяин полиса не назван](errors.md#polis/POLIS_OWNER_APP_ABSENT), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [День раньше, чем можно](errors.md#polis/POLIS_PERIOD_DAY_EARLY), [Id периода занят](errors.md#polis/POLIS_PERIOD_ID_TAKEN)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `isPerson` — Любой человек, за себя; отказ: «Это человек делает сам за себя.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `periodId` | string (uuid) | нет | Id нового периода от приложения: повтор с ним второй записи не сделает; нет — даст polis |
| `happened` | object (поля — в Def, отпечаток 792c) | нет | Когда это случилось, если отправлено позже; называет только приложение-хозяин |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `periodId` | string (uuid) | да | Идентификатор периода участника |
