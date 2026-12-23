<!-- dmg-core docs gen — не править -->

# Имена людей

Вид: UC (`useCase`) · id: `polis/users/getPeople`

По списку идентификаторов — имена людей и те идентификаторы, которых справочник не знает. Только для других модулей.

Код: `platform/domain/src/users/user/uc/get-people.uc.ts`, `backend/users/src/user/uc/get-people.uc.ts`

## Связи

- → Работает с агрегатом: [Человек](user.md)
- ← Вызывает UC: [Принять человека](../polis/acceptMember.md), [Компания](../polis/getPolis.md), [История компании](../polis/getPolisHistory.md), [Список компаний](../polis/listPolises.md), [Зарегистрировать компанию](../polis/registerPolis.md), [Проект](../projects/getProject.md), [История проекта](../projects/getProjectHistory.md), [Проекты компании](../projects/listProjects.md)

## Свойства

- `type`: query
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `personIds` | string (uuid)[] | да | О ком спрашивают |

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `people` | object[] (поля — в Def) | да | Кого справочник знает |
| `unknown` | string (uuid)[] | да | Кого справочник не знает |
