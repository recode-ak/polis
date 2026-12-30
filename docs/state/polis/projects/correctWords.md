<!-- dmg-core docs gen — не править -->

# Исправить свои слова

Вид: UC (`useCase`) · id: `polis/projects/correctWords` · открыт человеку

Меняет слова в своей записи: причину, сдачу, приёмку, замечание или что приняли, закрывая проект; чужие не исправить, даже организатору, свои — и после выхода из полиса, и в закрытом проекте. Запись называют её номером в истории проекта (поле `no`). Исправление — новая запись истории; прежние слова остаются видны рядом с новыми. Причину, которую не назвали сразу, не добавить. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.

Код: `platform/domain/src/projects/project/uc/correct-words.uc.ts`, `backend/projects/src/project/uc/correct-words.uc.ts`

## Связи

- → Проверяет правило: [Делает человек, а не агент](project.md#byPerson)
- → Публикует: [Слова исправлены](events.md#project/wordsCorrected)
- → Отказывает ошибкой: [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Записи нет](errors.md#project/PROJECT_RECORD_NOT_FOUND), [У этой записи нет таких слов](errors.md#project/PROJECT_WORDS_ABSENT)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canCorrect` — Автор записи; отказ: «Исправить можно только свои слова.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `record` | integer | да | Номер записи, чьи слова исправлены |
| `field` | "reason" \| "ready" \| "where" \| "words" | да | Какие слова записи: причина, что готово, где посмотреть, слова приёмки, возврата или закрытия выполненным |
| `text` | string | да | Новые слова |

Незнакомые поля — отказ.

### `output`

_Полей нет._
