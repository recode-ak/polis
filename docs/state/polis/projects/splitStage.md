<!-- dmg-core docs gen — не править -->

# Разделить стадию

Вид: UC (`useCase`) · id: `polis/projects/splitStage` · открыт человеку

Делит стадию, пока она не сдана: прежняя уходит из плана с причиной, на её месте встают части — не начатые, с её первым и нынешним сроком. Другой срок части ставит только перенос. Видно, из чего части и сколько стадий разделили. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.

Код: `platform/domain/src/projects/project/uc/split-stage.uc.ts`, `backend/projects/src/project/uc/split-stage.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner)
- → Публикует: [Стадия добавлена](events.md#project/stageAdded), [Стадия разделена](events.md#project/stageSplit)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
- → Работает с агрегатом: [Проект](project.md)
- ← Выполняет: [Дальше по плану](../stage-acceptance/index.md#planned), [Идёт](../stage-acceptance/index.md#started)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор управляющего полиса или руководитель проекта: `canOrganize` — Организатор управляющего полиса или `isManager` — Руководитель проекта, а у вложенной цели — и любой внешней над ней, пока он член полиса; отказ: «Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `stage` | integer | да | Номер стадии в проекте |
| `parts` | object[] (поля — в Def, отпечаток 406c) | да | Части по порядку, от 2 до 20; срока у части нет |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `stages` | integer[] | да | Номера частей по порядку |
