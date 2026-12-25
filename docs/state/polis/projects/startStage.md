<!-- dmg-core docs gen — не править -->

# Начать стадию

Вид: UC (`useCase`) · id: `polis/projects/startStage` · открыт человеку

Отмечает, что стадию взяли в работу; идти могут несколько сразу. День и автор видны всем и остаются в истории.

Код: `platform/domain/src/projects/project/uc/start-stage.uc.ts`, `backend/projects/src/project/uc/start-stage.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Публикует: [Стадия начата](events.md#project/stageStarted)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
- → Работает с агрегатом: [Проект](project.md)
- ← Выполняет: [Дальше по плану](../stage-acceptance/index.md#planned)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор компании или руководитель проекта: `canOrganize` — Организатор компании или `isManager` — Руководитель проекта, пока он член компании; отказ: «Это может только организатор этой компании или руководитель проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `stage` | integer | да | Номер стадии в проекте |

Незнакомые поля — отказ.

### `output`

_Полей нет._
