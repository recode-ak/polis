<!-- dmg-core docs gen — не править -->

# Принять человека

Вид: UC (`useCase`) · id: `polis/polis/acceptMember` · открыт человеку

Принимает человека в компанию, сразу с голосом или без него; основание говорит, за что. Был участником — период закончен с пометкой, отдельной записи об уходе нет. Имя, день, автор и основание видны всем и остаются в истории, даже когда человек уйдёт. Сервис людей не ответил, а раньше polis этого человека не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: не принят, ничего не записано, повторить можно.

Код: `platform/domain/src/polis/polis/uc/accept-member.uc.ts`, `backend/polis/src/polis/uc/accept-member.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Проверяет правило: [Человека знает сервис людей](polis.md#personKnown), [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Человек принят](events.md#polis/accepted)
- → Отказывает ошибкой: [Уже член компании](errors.md#polis/POLIS_ALREADY_MEMBER), [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN)
- → Работает с агрегатом: [Полис](polis.md)
- ← Выполняет: [Зовут в компанию](../membership/index.md#invited)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `personId` | string (uuid) | да | Идентификатор человека, о котором запись |
| `voice` | boolean | да | Принят сразу с голосом |
| `basis` | string | да | Основание |

Незнакомые поля — отказ.

### `output`

_Полей нет._
