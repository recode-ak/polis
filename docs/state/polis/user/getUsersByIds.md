<!-- dmg-core docs gen — не править -->

# Люди по списку uuid

Вид: UC (`useCase`) · id: `polis/user/getUsersByIds` · открыт человеку · внешний модуль

Люди в порядке входа и без повторов. Кого нет ни в users, ни в unavailable, того сервис не знает.

## Связи

- → Работает с агрегатом: [Пользователь](user.md) (внешний модуль)
- ← Вызывает UC: [Что сделано по проекту](../labor/getProjectWork.md), [Запись работы](../labor/getWork.md), [Записи работы проекта](../labor/listWork.md), [Принять человека](../polis/acceptMember.md), [Компания](../polis/getPolis.md), [История компании](../polis/getPolisHistory.md), [Список компаний](../polis/listPolises.md), [Проект](../projects/getProject.md), [История проекта](../projects/getProjectHistory.md), [Проекты компании](../projects/listProjects.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `userIds` | string (uuid)[] | да | О ком спрашивают; длина любая |

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `users` | object[] (поля — в Def, отпечаток c437) | да | Известные люди |
| `unavailable` | string (uuid)[] | да | О ком спросить не у кого: сервис недоступен, в копии их нет. При работающем сервисе — пусто |
