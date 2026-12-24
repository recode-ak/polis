<!-- dmg-core docs gen — не править -->

# Чьи это репозитории

Вид: UC (`useCase`) · id: `polis/projects/findProjectsByRepos`

Открытые проекты всех компаний, к которым подключены эти репозитории. Адрес годится в любой записи — https, ssh, git@. Адреса нет в ответе — он ничей, отключён, у закрытого проекта или его не разобрать.

Код: `platform/domain/src/projects/project/uc/find-projects-by-repos.uc.ts`, `backend/projects/src/project/uc/find-projects-by-repos.uc.ts`

## Связи

- → Работает с агрегатом: [Проект](project.md)
- ← Вызывает UC: [Принять часть сессии](../artifacts/acceptSessionPart.md)

## Свойства

- `type`: query
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `repos` | string[] | да | Адреса, до 200, каждый до 300 знаков | внутри: секрет |

Незнакомые поля — отказ.

### `output`

Массив:

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `repo` | string | да | Адрес репозитория, как его записал вызывающий | секрет |
| `projectId` | string (uuid) | да | Идентификатор сущности |  |
