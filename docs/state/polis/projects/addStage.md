<!-- dmg-core docs gen — не править -->

# Добавить стадию

Вид: UC (`useCase`) · id: `polis/projects/addStage` · открыт человеку

Добавляет стадию в конец плана или перед названной: что будет готово и как это проверить — порознь. Срока нет — не назван. Номер стадии не меняется, по нему её называют остальные действия. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода от правки плана не меняется.

Код: `platform/domain/src/projects/project/uc/add-stage.uc.ts`, `backend/projects/src/project/uc/add-stage.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Публикует: [Стадия добавлена](events.md#project/stageAdded)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND)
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
| `name` | string | да | Имя стадии |
| `result` | string | да | Что будет готово |
| `check` | string | да | Как проверить, что готово |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |
| `before` | integer | нет | Перед какой стадией поставить; нет — в конец плана |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `stage` | integer | да | Номер стадии в проекте |
