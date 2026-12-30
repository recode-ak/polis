<!-- dmg-core docs gen — не править -->

# Дать цели свой полис

Вид: UC (`useCase`) · id: `polis/projects/giveOwnPolis` · открыт человеку

Цель выросла и становится проектом: дальше управляют ею организаторы названного полиса, а ведёт его руководитель. Даёт организатор полиса, где цель стоит; полис заводят раньше — foundPolis, вид project, прямо внутри того же полиса, — и дела у него ещё нет. Открытых задач у цели нет: их раньше закрывают или убирают из неё, moveTask; нет и открытых вложенных, а закрытые остаются при ней прошлым. Самой вложенной свой полис не дать. Id, сроки, история и «Труд» остаются при деле. Прежний руководитель и организаторы, если в новом полисе их нет, больше дела не меняют. Принимающий, если он не организатор и не участник нового полиса, снимается той же записью: назвать другого — assignAcceptor. Цель стояла в «Текущих» — из них уходит, и это в той же записи. Обратно целью проект не станет. Какой полис, причина, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/give-own-polis.uc.ts`, `backend/projects/src/project/uc/give-own-polis.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson), [Цель верхняя](project.md#goalTop), [Внутри дела всё закрыто](project.md#insideClosed), [Это цель](project.md#noOwnPolis), [У своего полиса ещё нет проекта](project.md#ownPolisFree), [Свой полис стоит там же, где проект](project.md#ownPolisHere), [Свой полис — полис-проект](project.md#ownPolisIsProject)
- → Публикует: [Сменился принимающий](events.md#project/acceptorChanged), [Цель стала проектом](events.md#project/ownPolisGiven)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS), [Цель вложенная](errors.md#project/PROJECT_INSIDE_GOAL), [Внутри дела ещё открыто](errors.md#project/PROJECT_INSIDE_OPEN), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [У полиса уже есть проект](errors.md#project/PROJECT_OWN_POLIS_BUSY), [Это не полис-проект](errors.md#project/PROJECT_OWN_POLIS_WRONG_KIND), [Полис проекта стоит не здесь](errors.md#project/PROJECT_OWN_POLIS_WRONG_PLACE)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `ownPolisId` | string (uuid) | да | Идентификатор полиса, который станет своим у этого дела |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
