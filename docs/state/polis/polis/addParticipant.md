<!-- dmg-core docs gen — не править -->

# Добавить участника

Вид: UC (`useCase`) · id: `polis/polis/addParticipant` · открыт человеку

Делает человека участником полиса: без голоса и прав организатора. Набор может быть и закрыт. Вернувшийся начинает новый период. Причина — по желанию; имя, день, автор и причина видны всем и остаются в истории. Сервис людей не ответил, а раньше polis этого человека не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.

Код: `platform/domain/src/polis/polis/uc/add-participant.uc.ts`, `backend/polis/src/polis/uc/add-participant.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Проверяет правило: [Человека знает сервис людей](polis.md#personKnown)
- → Публикует: [Добавлен в участники](events.md#polis/participantAdded)
- → Отказывает ошибкой: [Уже член компании](errors.md#polis/POLIS_ALREADY_MEMBER), [Уже участник](errors.md#polis/POLIS_ALREADY_PARTICIPANT), [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Id периода занят](errors.md#polis/POLIS_PERIOD_ID_TAKEN), [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN)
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
| `periodId` | string (uuid) | нет | Id нового периода от приложения: повтор с ним второй записи не сделает; нет — даст polis |
| `basis` | string | нет | Основание |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `periodId` | string (uuid) | да | Идентификатор периода участника |
