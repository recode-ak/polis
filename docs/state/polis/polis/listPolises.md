<!-- dmg-core docs gen — не править -->

# Список полисов

Вид: UC (`useCase`) · id: `polis/polis/listPolises` · открыт человеку

Все компании, проекты-полисы и подразделения в порядке заведения: имя, вид, внутри кого стоит, день заведения, руководитель, приложение-хозяин, сколько своих членов с голосом и без — людей вложенных и участников в счёте нет, — открыт ли набор, закрыт ли полис. Закрытые — в том же списке.

Код: `platform/domain/src/polis/polis/uc/list-polises.uc.ts`, `backend/polis/src/polis/uc/list-polises.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Работает с агрегатом: [Полис](polis.md)
- ← Вызывает UC: [Открытые задачи приложения](../projects/listAppTasks.md), [Что человек поручил](../projects/listAuthoredTasks.md), [Открытые проекты](../projects/listOpenProjects.md), [Задачи человека](../projects/listPersonTasks.md), [Собрать итоги дня и недели](../reports/index.md#collectDaySummaries), [Метка отчётности](../reports/getReportingMark.md), [Час итога дня](../reports/getSummaryTime.md), [Расписание недели](../reports/getWeekTime.md), [Итоги дней](../reports/listDaySummaries.md), [Что сделал человек за дни](../reports/listPersonReports.md), [Что сделано за дни](../reports/listReports.md), [Записи итога](../reports/listSummaryEntries.md), [Недели дела](../reports/listWeeks.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

_Полей нет._

Незнакомые поля — отказ.

### `output`

Массив:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя компании |
| `kind` | string | да | Вид полиса: company — компания, project — проект-полис, department — подразделение; могут появиться новые |
| `parentId` | string (uuid) | нет | Внутри кого стоит; нет — стоит сам |
| `ownerApp` | string | нет | Приложение, которое ведёт полис, — имя из listApps: меняют полис и его дела только из него. Нет — не назван, меняют из любого: от родителя хозяин не переходит |
| `enrollmentOpen` | boolean | нет | Набор открыт: в участники вступают сами; нет — закрыт, добавляет организатор или приложение-хозяин |
| `closed` | object (поля — в Def, отпечаток 53c1) | нет | Полис закрыт вместе со своим проектом: когда и почему; нет — открыт |
| `since` | integer | да | Время регистрации |
| `leader` | object (поля — в Def, отпечаток 9a36) | да | Человек |
| `withVoice` | integer | да | Сколько членов с голосом |
| `withoutVoice` | integer | да | Сколько членов без голоса |
| `formerNames` | string[] | нет | Прежние имена; нет — имени не меняли |
