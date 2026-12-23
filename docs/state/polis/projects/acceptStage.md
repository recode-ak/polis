<!-- dmg-core docs gen — не править -->

# Принять стадию

Вид: UC (`useCase`) · id: `polis/projects/acceptStage` · открыт человеку

Принимает сданную стадию насовсем: откатить нельзя, доделка — новая стадия. Со слов заказчика или своими, ставит система: есть у проекта заказчик в этот день — с его слов. Это заявляет руководитель, система слов не проверяет. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/accept-stage.uc.ts`, `backend/projects/src/project/uc/accept-stage.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Публикует: [Стадия принята](events.md#project/stageAccepted)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
- → Работает с агрегатом: [Проект](project.md)
- ← Выполняет: [Ждёт приёмки](../stage-acceptance/index.md#submitted)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canLead` — Руководитель компании; отказ: «Это может только руководитель.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `stage` | integer | да | Номер стадии в проекте |
| `words` | string | да | Слова приёмки |

### `output`

_Полей нет._
