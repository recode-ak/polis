<!-- dmg-core docs gen — не править -->

# Изменить стадию

Вид: UC (`useCase`) · id: `polis/projects/changeStage` · открыт человеку

Меняет имя стадии, что будет готово или как это проверить, пока она не сдана; чего не назвать, то прежнее. Причина — по желанию; не назвал — позже не добавить. Прежний текст остаётся в истории, день правки виден у стадии. Срок здесь не меняется — его переносят. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.

Код: `platform/domain/src/projects/project/uc/change-stage.uc.ts`, `backend/projects/src/project/uc/change-stage.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner)
- → Публикует: [Стадия изменена](events.md#project/stageChanged)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор управляющего полиса или руководитель проекта: `canOrganize` — Организатор управляющего полиса или `isManager` — Руководитель проекта, а у вложенной цели — и любой внешней над ней, пока он член полиса; отказ: «Это может только организатор полиса, который управляет делом, или руководитель проекта. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `stage` | integer | да | Номер стадии в проекте |
| `name` | string | нет | Имя стадии |
| `result` | string | нет | Что будет готово |
| `check` | string | нет | Как проверить, что готово |
| `reason` | string | нет | Причина; нет — не назвали, позже не добавить |

Незнакомые поля — отказ.

### `output`

_Полей нет._
