<!-- dmg-core docs gen — не править -->

# Сдать вложенную цель

Вид: UC (`useCase`) · id: `polis/projects/submitGoal` · открыт человеку

Сдаёт вложенную цель на приёмку: что готово и где посмотреть. Внутри всё должно быть закрыто — и цели, и задачи. Сдана — ещё не принята: решает её принимающий, нет — принимающий внешней, нет — руководитель внешней. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/submit-goal.uc.ts`, `backend/projects/src/project/uc/submit-goal.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин или агент](../polis/polis.md#sentByOwnerOrAgent), [Цель вложенная](project.md#goalNested), [Внутри дела всё закрыто](project.md#insideClosed)
- → Публикует: [Вложенная цель сдана](events.md#project/goalSubmitted), [Вложенная цель ждёт приёмки](events.md#project/nestedAwaits)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE), [Внутри дела ещё открыто](errors.md#project/PROJECT_INSIDE_OPEN), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Цель верхняя](errors.md#project/PROJECT_NOT_NESTED)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор управляющего полиса или руководитель проекта: `canOrganize` — Организатор управляющего полиса или `isManager` — Руководитель проекта, а у вложенной цели — и любой внешней над ней, пока он член полиса; отказ: «Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `ready` | string | да | Что готово |
| `where` | string | да | Где посмотреть |

Незнакомые поля — отказ.

### `output`

_Полей нет._
