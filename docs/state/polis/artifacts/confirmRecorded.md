<!-- dmg-core docs gen — не править -->

# Подтвердить запись

Вид: UC (`useCase`) · id: `polis/artifacts/confirmRecorded`

Кусок записан в «Труд» — больше его не отдавать, пока не поправится время его ходов. Звать после записи: подтверждённое раньше потерялось бы. Второй раз ничего не меняет.

Код: `platform/domain/src/artifacts/session/uc/confirm-recorded.uc.ts`, `backend/artifacts/src/session/uc/confirm-recorded.uc.ts`

## Связи

- → Отказывает ошибкой: [Куска нет](errors.md#session/SESSION_CHUNK_NOT_FOUND)
- → Работает с агрегатом: [Сессия](session.md)
- ← Вызывает UC: [Записать работу](../labor/index.md#recordWork)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `sessionId` | string (uuid) | да | Идентификатор сессии в «Артефактах» |
| `workId` | string (uuid) | да | Идентификатор куска; у записи «Труда» он тот же |

Незнакомые поля — отказ.

### `output`

_Полей нет._
