<!-- dmg-core docs gen — не править -->

# Снять голос

Вид: UC (`useCase`) · id: `polis/polis/revokeVoice` · открыт человеку

Снимает голос; человек остаётся членом. У организатора голос не снять: сначала его выводят из организаторов, а руководитель до этого передаёт руководство. Основание, день и автор видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/revoke-voice.uc.ts`, `backend/polis/src/polis/uc/revoke-voice.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Голос снят](events.md#polis/voiceRevoked)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Руководителя нельзя исключить, лишить голоса или вывести из организаторов](errors.md#polis/POLIS_LEADER_PROTECTED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не член компании](errors.md#polis/POLIS_NOT_MEMBER), [Организатору нужен голос](errors.md#polis/POLIS_ORGANIZER_NEEDS_VOICE), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [Голоса и так нет](errors.md#polis/POLIS_VOICE_ABSENT)
- → Работает с агрегатом: [Полис](polis.md)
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
