<!-- dmg-core docs gen — не править -->

# Добавить участника

Вид: UC (`useCase`) · id: `polis/polis/addParticipant` · открыт человеку

Делает человека участником полиса: без голоса и прав организатора. Набор может быть и закрыт. Вернувшийся начинает новый период. Причина — по желанию. Человека за вызовом нет — это может приложение, которое ведёт полис, и только с причиной; автор записи — оно. Случилось раньше — happened; перенесённому, happened.imported, причина не нужна. Имя, день, автор и причина видны всем и остаются в истории. Сервис людей не ответил, а раньше polis этого человека не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.

Код: `platform/domain/src/polis/polis/uc/add-participant.uc.ts`, `backend/polis/src/polis/uc/add-participant.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Проверяет правило: [День события называет хозяин](polis.md#ownerNamed), [Человека знает сервис людей](polis.md#personKnown), [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Добавлен в участники](events.md#polis/participantAdded)
- → Отказывает ошибкой: [Уже член компании](errors.md#polis/POLIS_ALREADY_MEMBER), [Уже участник](errors.md#polis/POLIS_ALREADY_PARTICIPANT), [Нужна причина](errors.md#polis/POLIS_BASIS_REQUIRED), [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Хозяин полиса не назван](errors.md#polis/POLIS_OWNER_APP_ABSENT), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [День раньше, чем можно](errors.md#polis/POLIS_PERIOD_DAY_EARLY), [Id периода занят](errors.md#polis/POLIS_PERIOD_ID_TAKEN), [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN)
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
| `happened` | object (поля — в Def, отпечаток 1912) | нет | Когда это случилось, если отправлено позже или перенесено; называет только приложение-хозяин |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `periodId` | string (uuid) | да | Идентификатор периода участника |
