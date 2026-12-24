<!-- dmg-core docs gen — не править -->

# Стереть слова куска

Вид: UC (`useCase`) · id: `polis/artifacts/eraseWords`

Стирает из сохранённой сессии слова одного куска: реплики, ответы агента и что о нём сказала модель. Вернуть нельзя. Время ходов, их источник и счёт вырезанного остаются, другие куски — тоже. Второй раз ничего не меняет.

Код: `platform/domain/src/artifacts/session/uc/erase-words.uc.ts`, `backend/artifacts/src/session/uc/erase-words.uc.ts`

## Связи

- → Отказывает ошибкой: [Куска нет](errors.md#session/SESSION_CHUNK_NOT_FOUND)
- → Работает с агрегатом: [Сессия](session.md)
- ← Вызывает UC: [Скрыть запись](../labor/hideWork.md)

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
