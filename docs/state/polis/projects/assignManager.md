<!-- dmg-core docs gen — не править -->

# Сменить руководителя проекта

Вид: UC (`useCase`) · id: `polis/projects/assignManager` · открыт человеку

Ставит проекту другого руководителя: любого члена компании. Прежний, если он не организатор компании, менять проект больше не может, но виден в истории и свои слова исправит. Причина обязательна. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/assign-manager.uc.ts`, `backend/projects/src/project/uc/assign-manager.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Проверяет правило: [Руководитель проекта — член компании](project.md#managerIsMember)
- → Публикует: [Сменён руководитель проекта](events.md#project/managerAssigned)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Вести проект может только член компании](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `managerId` | string (uuid) | да | Идентификатор руководителя проекта |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
