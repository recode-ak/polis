<!-- dmg-core docs gen — не править -->

# Сменить руководителя цели

Вид: UC (`useCase`) · id: `polis/projects/assignManager` · открыт человеку

Ставит цели другого руководителя: любого члена компании. У проекта со своим полисом руководителя меняют в самом полисе — changeLeader. Прежний, если он не организатор компании, менять цель больше не может, но виден в истории и свои слова исправит. Причина обязательна. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/assign-manager.uc.ts`, `backend/projects/src/project/uc/assign-manager.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Делает человек, а не агент](project.md#byPerson), [Руководитель проекта — член полиса](project.md#managerIsMember), [Это цель](project.md#noOwnPolis)
- → Публикует: [Сменён руководитель проекта](events.md#project/managerAssigned)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS), [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `managerId` | string (uuid) | да | Идентификатор руководителя проекта |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
