<!-- dmg-core docs gen — не править -->

# Исключить

Вид: UC (`useCase`) · id: `polis/polis/excludeMember` · открыт человеку

Исключает члена компании вместе с голосом и местом среди организаторов. Руководителя не исключить: сначала передают руководство. Основание, день и автор видны всем и остаются в истории; принять снова можно. Приняли по ошибке — так и напиши в основании.

Код: `platform/domain/src/polis/polis/uc/exclude-member.uc.ts`, `backend/polis/src/polis/uc/exclude-member.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Человек исключён](events.md#polis/excluded)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Руководителя нельзя исключить, лишить голоса или вывести из организаторов](errors.md#polis/POLIS_LEADER_PROTECTED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не член компании](errors.md#polis/POLIS_NOT_MEMBER), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)
- → Работает с агрегатом: [Полис](polis.md)
- ← Выполняет: [Член с голосом](../membership/index.md#withVoice), [Член без голоса](../membership/index.md#withoutVoice)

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
