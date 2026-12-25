<!-- dmg-core docs gen — не править -->

# Исправить основание

Вид: UC (`useCase`) · id: `polis/polis/correctBasis` · открыт человеку

Меняет слова основания в своей записи: чужое не исправить, даже организатору. Вид и предел — как у самой записи: в одну строку до 500 знаков, у смены руководителя — в несколько строк до 4000. Прежние слова остаются в истории и видны всем, а само исправление — ещё одна запись: кто, когда, что было.

Код: `platform/domain/src/polis/polis/uc/correct-basis.uc.ts`, `backend/polis/src/polis/uc/correct-basis.uc.ts`

## Связи

- → Публикует: [Слова исправлены](events.md#polis/wordsCorrected)
- → Отказывает ошибкой: [У этой записи нет основания](errors.md#polis/POLIS_BASIS_ABSENT), [Основание уже такое](errors.md#polis/POLIS_BASIS_SAME), [Компании нет](errors.md#polis/POLIS_NOT_FOUND), [Записи нет](errors.md#polis/POLIS_RECORD_NOT_FOUND)
- → Работает с агрегатом: [Компания](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canCorrect` — Автор записи; отказ: «Исправить можно только своё основание.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `record` | integer | да | Номер записи в истории компании |
| `basis` | string | да | Новое основание: в одну строку до 500 знаков, у смены руководителя — в несколько строк до 4000 |

Незнакомые поля — отказ.

### `output`

_Полей нет._
