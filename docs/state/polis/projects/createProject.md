<!-- dmg-core docs gen — не править -->

# Завести проект

Вид: UC (`useCase`) · id: `polis/projects/createProject` · открыт человеку

Заводит проект компании: результат, кто ведёт, заказчик и срок. Заказчика нет — проект для себя, срока нет — не назван. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать, заказчика можно назвать и без имени — «частная клиника».

Код: `platform/domain/src/projects/project/uc/create-project.uc.ts`, `backend/projects/src/project/uc/create-project.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Проверяет правило: [Руководитель проекта — член компании](project.md#managerIsMember), [Имя свободно в компании](project.md#nameFree)
- → Публикует: [Проект заведён](events.md#project/created)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Вести проект может только член компании](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор компании |
| `name` | string | да | Имя проекта |
| `result` | string | да | Результат проекта |
| `managerId` | string (uuid) | да | Идентификатор руководителя проекта |
| `customer` | string | нет | Заказчик, как его назвали; нет — проект для себя |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
