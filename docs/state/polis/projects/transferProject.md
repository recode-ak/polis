<!-- dmg-core docs gen — не править -->

# Передать цель

Вид: UC (`useCase`) · id: `polis/projects/transferProject` · открыт человеку

Передаёт цель другому полису — компании, подразделению или проекту-полису. Проект со своим полисом не передаётся: он стоит там же, где полис; не передают и вложенную, и цель, внутри которой заводили другие. Передаёт организатор обоих полисов; закрытому полису не передать. Руководитель цели уже должен быть членом нового полиса, а нынешнее имя — свободно там. Открытых задач у цели нет: их раньше закрывают или убирают из неё, moveTask; закрытые остаются за прежним полисом. Принимающий, если он не организатор и не участник нового полиса, снимается той же записью: назвать другого — assignAcceptor. Сроки, руководитель, история и «Труд» остаются при ней, и место то же: из «Текущих» — в «Текущие» нового полиса; права дальше считаются по новому полису. По прежнему адресу «компания/проект» её больше не найти, имя там свободно. Откуда, куда, причина, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/transfer-project.uc.ts`, `backend/projects/src/project/uc/transfer-project.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Полис открыт](../polis/polis.md#polisOpen), [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson), [Цель верхняя](project.md#goalTop), [Внутри дела всё закрыто](project.md#insideClosed), [Руководитель проекта — член полиса](project.md#managerIsMember), [Имя свободно в полисе](project.md#nameFree), [Внутри целей не заводили](project.md#noGoalsInside), [Это цель](project.md#noOwnPolis)
- → Публикует: [Сменился принимающий](events.md#project/acceptorChanged), [Проект изменён](events.md#project/changed)
- → Отказывает ошибкой: [Полис закрыт](../polis/errors.md#polis/POLIS_CLOSED), [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Внутри цели заводили другие](errors.md#project/PROJECT_HAS_GOALS), [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS), [Цель вложенная](errors.md#project/PROJECT_INSIDE_GOAL), [Внутри дела ещё открыто](errors.md#project/PROJECT_INSIDE_OPEN), [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canTransfer` — Организатор обоих полисов; отказ: «Передать цель может только организатор обоих полисов: того, где она стоит, и того, куда её передают. Кто организатор, скажет getPolis: пусть передаст тот, кто ведёт оба, или стань организатором второго. Проект со своим полисом не передают никому.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `polisId` | string (uuid) | да | Идентификатор полиса, которому передают |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
