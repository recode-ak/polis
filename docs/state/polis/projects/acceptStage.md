<!-- dmg-core docs gen — не править -->

# Принять стадию

Вид: UC (`useCase`) · id: `polis/projects/acceptStage` · открыт человеку

Принимает сданную стадию насовсем: откатить нельзя, доделка — новая стадия. Со слов заказчика или проверили сами — говорит организатор, который принял, система слов не проверяет. Заказчик сказал раньше — об этом в словах: день приёмки — день записи. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/accept-stage.uc.ts`, `backend/projects/src/project/uc/accept-stage.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Публикует: [Стадия принята](events.md#project/stageAccepted)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [У проекта нет заказчика](errors.md#project/PROJECT_CUSTOMER_ABSENT), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
- → Работает с агрегатом: [Проект](project.md)
- ← Выполняет: [Ждёт приёмки](../stage-acceptance/index.md#submitted)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `stage` | integer | да | Номер стадии в проекте |
| `words` | string | да | Слова приёмки |
| `basis` | "customer" \| "own" | да | Как приняли: customer — со слов заказчика, own — проверили сами. Говорит принявший, система не проверяет |

Незнакомые поля — отказ.

### `output`

_Полей нет._
