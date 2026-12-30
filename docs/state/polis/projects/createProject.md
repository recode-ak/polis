<!-- dmg-core docs gen — не править -->

# Завести проект

Вид: UC (`useCase`) · id: `polis/projects/createProject` · открыт человеку

Заводит дело полиса: результат, кто ведёт, заказчик и срок. Назван руководитель (managerId) — это цель: ею управляют организаторы полиса, где она стоит. Назван свой полис (ownPolisId) — это проект: управляют им организаторы его полиса, ведёт руководитель полиса; полис заводят раньше — foundPolis, вид project, прямо внутри того же polisId. Нужно одно из двух; цели свой полис дают и потом, giveOwnPolis. Цель сразу в «Текущие» — current, перемещают её и потом, moveProject. Закрытый полис новых дел не берёт. Id можно дать свой: тогда повтор после обрыва ответит PROJECT_ID_TAKEN, а второго дела не появится. Дело завели раньше и теперь переносят — happened. Приложение, которое ведёт полис, может и само, без человека, но только с целью: автором в истории будет оно. Заказчика нет — проект для себя, срока нет — не назван. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать, заказчика можно назвать и без имени — «частная клиника».

Код: `platform/domain/src/projects/project/uc/create-project.uc.ts`, `backend/projects/src/project/uc/create-project.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Полис открыт](../polis/polis.md#polisOpen), [День события называет хозяин](../polis/polis.md#polisOwnerNamed), [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson), [Id свободен](project.md#idFree), [Руководитель проекта — член полиса](project.md#managerIsMember), [Имя свободно в полисе](project.md#nameFree), [У своего полиса ещё нет проекта](project.md#ownPolisFree), [Свой полис стоит там же, где проект](project.md#ownPolisHere), [Свой полис — полис-проект](project.md#ownPolisIsProject)
- → Публикует: [Проект заведён](events.md#project/created)
- → Отказывает ошибкой: [Полис закрыт](../polis/errors.md#polis/POLIS_CLOSED), [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Хозяин полиса не назван](../polis/errors.md#polis/POLIS_OWNER_APP_ABSENT), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Id занят](errors.md#project/PROJECT_ID_TAKEN), [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN), [У полиса уже есть проект](errors.md#project/PROJECT_OWN_POLIS_BUSY), [Это не полис-проект](errors.md#project/PROJECT_OWN_POLIS_WRONG_KIND), [Полис проекта стоит не здесь](errors.md#project/PROJECT_OWN_POLIS_WRONG_PLACE)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | нет | Id нового проекта от приложения; нет — даст сервер |
| `polisId` | string (uuid) | да | Идентификатор компании |
| `name` | string | да | Имя проекта |
| `result` | string | да | Результат проекта |
| `managerId` | string (uuid) | нет | Кто ведёт цель; нет — назван ownPolisId |
| `ownPolisId` | string (uuid) | нет | Свой полис проекта: руководит проектом тот, кто ведёт этот полис; нет — это цель, её ведёт названный человек. Называют при заведении или дают цели потом, giveOwnPolis, и насовсем |
| `customer` | string | нет | Заказчик, как его назвали; нет — проект для себя |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |
| `current` | true | нет | true — сразу в «Текущие», только цель; в «Дела» — поле не передавать |
| `happened` | object (поля — в Def, отпечаток eeec) | нет | Прошлое переносят: когда это случилось; называет только приложение-хозяин |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
