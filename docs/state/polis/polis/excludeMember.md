<!-- dmg-core docs gen — не править -->

# Исключить

Вид: UC (`useCase`) · id: `polis/polis/excludeMember` · открыт человеку

Исключает члена компании вместе с голосом. Основание, день и автор видны всем и остаются в истории; принять снова можно. Приняли по ошибке — так и напиши в основании.

Код: `platform/domain/src/polis/polis/uc/exclude-member.uc.ts`, `backend/polis/src/polis/uc/exclude-member.uc.ts`

## Связи

- → Публикует: [Человек исключён](events.md#polis/memberExcluded)
- → Отказывает ошибкой: [Руководителя нельзя исключить или лишить голоса](errors.md#polis/POLIS_LEADER_PROTECTED), [Компании нет](errors.md#polis/POLIS_NOT_FOUND), [Не член компании](errors.md#polis/POLIS_NOT_MEMBER)
- → Работает с агрегатом: [Компания](polis.md)
- ← Выполняет: [Член с голосом](../membership/index.md#withVoice), [Член без голоса](../membership/index.md#withoutVoice)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canLead` — Руководитель компании; отказ: «Это может только руководитель этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `personId` | string (uuid) | да | Идентификатор человека, о котором запись |
| `basis` | string | да | Основание |

Незнакомые поля — отказ.

### `output`

_Полей нет._
