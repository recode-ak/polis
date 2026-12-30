<!-- dmg-core docs gen — не править -->

# Начать вложенную цель

Вид: UC (`useCase`) · id: `polis/projects/startGoal` · открыт человеку

Отмечает, что вложенную цель взяли в работу; идти могут несколько сразу. Внешняя от этого не начинается. Приложение, которое ведёт полис, может и само, без человека: автором в истории будет оно; сдаёт и принимает человек. День и автор видны всем и остаются в истории.

Код: `platform/domain/src/projects/project/uc/start-goal.uc.ts`, `backend/projects/src/project/uc/start-goal.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин или агент](../polis/polis.md#sentByOwnerOrAgent), [Цель вложенная](project.md#goalNested)
- → Публикует: [Вложенная цель начата](events.md#project/goalStarted)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Цель верхняя](errors.md#project/PROJECT_NOT_NESTED)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор управляющего полиса или руководитель проекта: `canOrganize` — Организатор управляющего полиса или `isManager` — Руководитель проекта, а у вложенной цели — и любой внешней над ней, пока он член полиса; отказ: «Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |

Незнакомые поля — отказ.

### `output`

_Полей нет._
