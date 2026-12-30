<!-- dmg-core docs gen — не править -->

# Переместить цель

Вид: UC (`useCase`) · id: `polis/projects/moveProject` · открыт человеку

Перемещает открытую цель в «Текущие» её полиса или обратно в «Дела». Перемещает любой организатор полиса, где она стоит. Задачи, люди и сроки прежние, причины не нужно: откуда и куда — в истории. Она уже там — PROJECT_NOTHING_CHANGED. У проекта со своим полисом места нет: он всегда в «Делах»; нет и у вложенной цели: она там же, где верхняя. В другой полис цель передают — transferProject, место при этом сохраняется.

Код: `platform/domain/src/projects/project/uc/move-project.uc.ts`, `backend/projects/src/project/uc/move-project.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson), [Цель верхняя](project.md#goalTop), [Это цель](project.md#noOwnPolis)
- → Публикует: [Проект изменён](events.md#project/changed)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS), [Цель вложенная](errors.md#project/PROJECT_INSIDE_GOAL), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `current` | boolean | да | Куда: да — в «Текущие», нет — в «Дела» |

Незнакомые поля — отказ.

### `output`

_Полей нет._
