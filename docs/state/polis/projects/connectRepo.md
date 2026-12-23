<!-- dmg-core docs gen — не править -->

# Подключить репозиторий

Вид: UC (`useCase`) · id: `polis/projects/connectRepo` · открыт человеку

Называет репозиторий проекта; один и тот же узнаётся, как бы его ни записали: git@…, https://… или хост/путь. Репозиторий бывает у одного открытого проекта; занят — отказ назовёт тот проект, даже чужой компании. Право на репозиторий не проверяется. Адрес, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать, имя закрытого репозитория — тоже.

Код: `platform/domain/src/projects/project/uc/connect-repo.uc.ts`, `backend/projects/src/project/uc/connect-repo.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Проверяет правило: [Репозиторий свободен](project.md#repoFree)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Адрес репозитория не разобрать](errors.md#project/PROJECT_REPO_ADDRESS_INVALID), [Репозиторий уже у другого проекта](errors.md#project/PROJECT_REPO_TAKEN)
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

Незнакомые поля — отказ.

### `output`

_Полей нет._
