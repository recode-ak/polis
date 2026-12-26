<!-- dmg-core docs gen — не править -->

# Записать путь к голосу

Вид: UC (`useCase`) · id: `polis/polis/setVoicePath` · открыт человеку

Записывает, как в компании получают голос. Действует со дня записи; прежняя редакция, день и автор остаются в истории и видны всем.

Код: `platform/domain/src/polis/polis/uc/set-voice-path.uc.ts`, `backend/polis/src/polis/uc/set-voice-path.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Путь к голосу записан](events.md#polis/voicePath)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER), [Путь к голосу уже такой](errors.md#polis/POLIS_VOICE_PATH_SAME)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `text` | string | да | Как в компании получают голос |

Незнакомые поля — отказ.

### `output`

_Полей нет._
