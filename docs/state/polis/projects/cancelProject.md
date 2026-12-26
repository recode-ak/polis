<!-- dmg-core docs gen — не править -->

# Отменить проект

Вид: UC (`useCase`) · id: `polis/projects/cancelProject` · открыт человеку

Передумали или завели по ошибке: закрывает проект насовсем, сколько бы стадий ни приняли, — принятое остаётся видно. Начали и не закончили — stopProject; что выбрать, решает человек, система не сверяет. Отменённый в ответах остановлен, state: stopped, и помечен: closed.cancelled. Открыть снова нельзя: после закрытия исправляют только слова записей. Причина обязательна. Имя остаётся за проектом. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/cancel-project.uc.ts`, `backend/projects/src/project/uc/cancel-project.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Публикует: [Проект остановлен или отменён](events.md#project/stopped)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)
- ← Выполняет: [Дальше по плану](../stage-acceptance/index.md#planned), [Идёт](../stage-acceptance/index.md#started), [Ждёт приёмки](../stage-acceptance/index.md#submitted)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
