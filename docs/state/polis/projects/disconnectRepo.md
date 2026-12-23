<!-- dmg-core docs gen — не править -->

# Отключить репозиторий

Вид: UC (`useCase`) · id: `polis/projects/disconnectRepo` · открыт человеку

Отключает репозиторий от проекта, в каком бы виде его ни назвать: он свободен для других. Причина обязательна. Адрес остаётся в истории. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/disconnect-repo.uc.ts`, `backend/projects/src/project/uc/disconnect-repo.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Адрес репозитория не разобрать](errors.md#project/PROJECT_REPO_ADDRESS_INVALID), [Такого репозитория у проекта нет](errors.md#project/PROJECT_REPO_NOT_CONNECTED)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canManage` — Руководитель компании или ведущий проекта: `canLead` — Руководитель компании или `isManager` — Ведущий проекта, пока он член компании; отказ: «Это может только руководитель этой компании или ведущий проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `repo` | string | да | Репозиторий |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
