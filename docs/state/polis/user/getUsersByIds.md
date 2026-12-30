<!-- dmg-core docs gen — не править -->

# Люди по списку uuid

Вид: UC (`useCase`) · id: `polis/user/getUsersByIds` · открыт человеку · внешний модуль

Люди в порядке входа и без повторов. Кого нет ни в users, ни в unavailable, того сервис не знает.

## Связи

- → Работает с агрегатом: [Пользователь](user.md) (внешний модуль)
- ← Вызывает UC: [История](../history/getHistory.md), [Что сделано по проекту](../labor/getProjectWork.md), [Запись работы](../labor/getWork.md), [Записи работы проекта](../labor/listWork.md), [Принять человека](../polis/acceptMember.md), [Добавить участника](../polis/addParticipant.md), [Завести полис внутри](../polis/foundPolis.md), [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md), [Участия человека](../polis/listPersonParticipations.md), [Список полисов](../polis/listPolises.md), [Зарегистрировать компанию](../polis/registerPolis.md), [«Текущие» полиса](../projects/getCurrent.md), [Проект](../projects/getProject.md), [Задача](../projects/getTask.md), [Открытые задачи приложения](../projects/listAppTasks.md), [Что человек поручил](../projects/listAuthoredTasks.md), [Вложенные цели, что ждут людей](../projects/listAwaitingGoals.md), [Вложенные цели](../projects/listNestedGoals.md), [Задачи человека](../projects/listPersonTasks.md), [Проекты компании](../projects/listProjects.md), [Задачи полиса](../projects/listTasks.md), [Отметить, о ком скажу](../questionnaires/markPeople.md), [Метка отчётности](../reports/getReportingMark.md), [Час итога дня](../reports/getSummaryTime.md), [Расписание недели](../reports/getWeekTime.md), [Итоги дней](../reports/listDaySummaries.md), [Что сделал человек за дни](../reports/listPersonReports.md), [Что сделано за дни](../reports/listReports.md), [Записи итога](../reports/listSummaryEntries.md), [Недели дела](../reports/listWeeks.md), [Открыть ловушку](../traps/openTrap.md)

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
