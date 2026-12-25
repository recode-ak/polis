<!-- dmg-core docs gen — не править -->

# Снять голос

Вид: UC (`useCase`) · id: `polis/polis/revokeVoice` · открыт человеку

Снимает голос; человек остаётся членом, а организатор — организатором. У руководителя голос не снять: сначала передают руководство. Основание, день и автор видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/revoke-voice.uc.ts`, `backend/polis/src/polis/uc/revoke-voice.uc.ts`

## Связи

- → Публикует: [Голос снят](events.md#polis/voiceRevoked)
- → Отказывает ошибкой: [Руководителя нельзя исключить, лишить голоса или вывести из организаторов](errors.md#polis/POLIS_LEADER_PROTECTED), [Компании нет](errors.md#polis/POLIS_NOT_FOUND), [Не член компании](errors.md#polis/POLIS_NOT_MEMBER), [Голоса и так нет](errors.md#polis/POLIS_VOICE_ABSENT)
- → Работает с агрегатом: [Компания](polis.md)
- ← Выполняет: [Член с голосом](../membership/index.md#withVoice)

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
