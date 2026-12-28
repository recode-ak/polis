<!-- dmg-core docs gen — не править -->

# Завести цель внутри цели

Вид: UC (`useCase`) · id: `polis/projects/addGoal` · открыт человеку

Заводит вложенную цель: что будет готово и, если названо, как это проверить. Встаёт последней или перед названной соседней; потом не переставить. Руководителя не назвали — ведёт руководитель внешней. Своего заказчика у вложенной нет: он у верхней. Глубина любая. Внутри цели либо стадии, либо вложенные цели; в закрытую, в сданную и в проект со своим полисом цель не кладут. Имя свободно среди соседних. Id можно дать свой: тогда повтор после обрыва ответит PROJECT_ID_TAKEN, что бы за это время ни стало с внешней, а второй цели не появится. Завели раньше и теперь переносят — happened. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/add-goal.uc.ts`, `backend/projects/src/project/uc/add-goal.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Полис открыт](../polis/polis.md#polisOpen), [День события называет хозяин](../polis/polis.md#polisOwnerNamed), [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Id свободен](project.md#idFree), [Руководитель проекта — член полиса](project.md#managerIsMember), [Имя свободно в полисе](project.md#nameFree), [Соседняя стоит в той же цели](project.md#neighbourHere), [Это цель](project.md#noOwnPolis), [В цели либо стадии, либо вложенные](project.md#onePlan), [Внешняя цель не ждёт приёмки](project.md#outerNotSubmitted), [Внешняя цель открыта](project.md#outerOpen)
- → Публикует: [Проект заведён](events.md#project/created)
- → Отказывает ошибкой: [Полис закрыт](../polis/errors.md#polis/POLIS_CLOSED), [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Хозяин полиса не назван](../polis/errors.md#polis/POLIS_OWNER_APP_ABSENT), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE), [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS), [Id занят](errors.md#project/PROJECT_ID_TAKEN), [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [План уже другой](errors.md#project/PROJECT_PLAN_BUSY)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор управляющего полиса или руководитель проекта: `canOrganize` — Организатор управляющего полиса или `isManager` — Руководитель проекта, а у вложенной цели — и любой внешней над ней, пока он член полиса; отказ: «Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `goalId` | string (uuid) | да | Внешняя цель: внутри неё заводят эту |
| `projectId` | string (uuid) | нет | Id новой цели от приложения; нет — даст сервер |
| `name` | string | да | Имя проекта |
| `result` | string | да | Результат проекта |
| `check` | string | нет | Как проверить, что готово; нет — не сказано |
| `managerId` | string (uuid) | нет | Кто ведёт; нет — руководитель внешней |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |
| `before` | string (uuid) | нет | Перед какой соседней поставить; нет — последней |
| `happened` | object (поля — в Def, отпечаток eeec) | нет | Прошлое переносят: когда это случилось; называет только приложение-хозяин |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
