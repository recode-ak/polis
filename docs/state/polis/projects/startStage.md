<!-- dmg-core docs gen — не править -->

# Начать стадию

Вид: UC (`useCase`) · id: `polis/projects/startStage` · открыт человеку

Отмечает, что стадию взяли в работу; идти могут несколько сразу. День и автор видны всем и остаются в истории.

Код: `platform/domain/src/projects/project/uc/start-stage.uc.ts`, `backend/projects/src/project/uc/start-stage.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner)
- → Публикует: [Стадия начата](events.md#project/stageStarted)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
- → Работает с агрегатом: [Проект](project.md)
- ← Выполняет: [Дальше по плану](../stage-acceptance/index.md#planned)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор управляющего полиса или руководитель проекта: `canOrganize` — Организатор управляющего полиса или `isManager` — Руководитель проекта, а у вложенной цели — и любой внешней над ней, пока он член полиса; отказ: «Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `stage` | integer | да | Номер стадии в проекте |

Незнакомые поля — отказ.

### `output`

_Полей нет._
