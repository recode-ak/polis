<!-- dmg-core docs gen — не править -->

# Дать голос

Вид: UC (`useCase`) · id: `polis/polis/grantVoice` · открыт человеку

Даёт голос члену компании; основание говорит, за что. День и автор записи — от системы, запись видна всем и остаётся в истории.

Код: `platform/domain/src/polis/polis/uc/grant-voice.uc.ts`, `backend/polis/src/polis/uc/grant-voice.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Голос дан](events.md#polis/voiceGranted)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не член компании](errors.md#polis/POLIS_NOT_MEMBER), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [Голос уже есть](errors.md#polis/POLIS_VOICE_ALREADY)
- → Работает с агрегатом: [Полис](polis.md)
- ← Выполняет: [Член без голоса](../membership/index.md#withoutVoice)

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
