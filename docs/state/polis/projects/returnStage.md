<!-- dmg-core docs gen — не править -->

# Вернуть стадию

Вид: UC (`useCase`) · id: `polis/projects/returnStage` · открыт человеку

Возвращает сданную стадию с замечанием: она снова идёт, пока её не сдадут ещё раз. Это ход. Кто, когда и почему вернул и в который раз, видно у стадии и после приёмки; прежняя сдача остаётся в истории. Принятую не вернуть. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/return-stage.uc.ts`, `backend/projects/src/project/uc/return-stage.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Публикует: [Стадия возвращена](events.md#project/stageReturned)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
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
| `words` | string | да | Что доделать |

Незнакомые поля — отказ.

### `output`

_Полей нет._
