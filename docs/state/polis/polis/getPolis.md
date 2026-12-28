<!-- dmg-core docs gen — не править -->

# Полис

Вид: UC (`useCase`) · id: `polis/polis/getPolis` · открыт человеку

Компания, проект-полис или подразделение сейчас: вид, внутри кого стоит, руководитель, приложение-хозяин, описание и путь к голосу с днём, с которого действуют, члены и день, с которого у них голос и с которого они организаторы, открыт ли набор, закрыт ли полис. Участников здесь нет: их называет getParticipants. Организаторы ведут полис наравне с руководителем, он среди них всегда. Описания или пути нет в ответе — полис их не записал. В `inside` — полисы внутри с их руководителем и людьми, среди своих членов тех людей нет; вложенная компания — без людей, пока не спросили `nested`. В `departments` и `companies` — подразделения и компании, что стоят прямо здесь, id и имя: у подразделения нет поля `companies`, у проекта — обоих. По имени, и по прежнему, находится только компания, что стоит сама; полис внутри — по идентификатору.

Код: `platform/domain/src/polis/polis/uc/get-polis.uc.ts`, `backend/polis/src/polis/uc/get-polis.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Полиса нет](errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [Полис](polis.md)
- ← Вызывает UC: [Принять вложенную цель](../projects/acceptGoal.md), [Принять стадию](../projects/acceptStage.md), [Завести цель внутри цели](../projects/addGoal.md), [Добавить стадию](../projects/addStage.md), [Назвать, сменить или снять принимающего](../projects/assignAcceptor.md), [Сменить руководителя цели](../projects/assignManager.md), [Поручить задачу другим](../projects/assignTask.md), [Отменить проект](../projects/cancelProject.md), [Отменить задачу](../projects/cancelTask.md), [Сменить вид полиса](../projects/changePolisKind.md), [Изменить проект](../projects/changeProject.md), [Изменить стадию](../projects/changeStage.md), [Исправить задачу](../projects/changeTask.md), [Закрыть проект выполненным](../projects/completeProject.md), [Выполнить задачу](../projects/completeTask.md), [Завести проект](../projects/createProject.md), [Поставить задачу](../projects/createTask.md), [Отказаться от задачи](../projects/declineTask.md), [«Текущие» полиса](../projects/getCurrent.md), [Проект](../projects/getProject.md), [Задача](../projects/getTask.md), [Дать цели свой полис](../projects/giveOwnPolis.md), [Перенести прошлую цель](../projects/importGoal.md), [Что человек поручил](../projects/listAuthoredTasks.md), [Вложенные цели, что ждут людей](../projects/listAwaitingGoals.md), [Выполненные поручения](../projects/listDoneTasks.md), [Вложенные цели](../projects/listNestedGoals.md), [Проекты компании](../projects/listProjects.md), [Задачи полиса](../projects/listTasks.md), [Переместить цель](../projects/moveProject.md), [Перенести срок стадии](../projects/moveStageDue.md), [Переместить задачу](../projects/moveTask.md), [Открыть задачу приложения](../projects/openAppTask.md), [Убрать стадию](../projects/removeStage.md), [Вернуть вложенную цель](../projects/returnGoal.md), [Вернуть стадию](../projects/returnStage.md), [Разделить стадию](../projects/splitStage.md), [Начать вложенную цель](../projects/startGoal.md), [Начать стадию](../projects/startStage.md), [Остановить проект](../projects/stopProject.md), [Сдать вложенную цель](../projects/submitGoal.md), [Сдать стадию](../projects/submitStage.md), [Сверить задачи приложения](../projects/syncAppTasks.md), [Взять задачу](../projects/takeTask.md), [Передать цель](../projects/transferProject.md), [Сделать задачу целью](../projects/turnIntoGoal.md), [Что сделано за дни](../reports/listReports.md), [Записать отчёт приложения](../reports/recordAppReport.md), [Пометить для отчётности](../reports/setReportingMark.md), [Назвать час итога дня](../reports/setSummaryTime.md), [Написать отчёт о своей работе](../reports/writeReport.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

Вариант 1:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `nested` | boolean | нет | Показать и людей вложенных компаний, и всё, что внутри них; нет — вложенная компания без людей и без своих вложенных |

Незнакомые поля — отказ.

Вариант 2:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `name` | string | да | Имя компании |
| `nested` | boolean | нет | Показать и людей вложенных компаний, и всё, что внутри них; нет — вложенная компания без людей и без своих вложенных |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя компании |
| `kind` | string | да | Вид полиса: company — компания, project — проект-полис, department — подразделение; могут появиться новые |
| `parent` | object (поля — в Def, отпечаток 2ce2) | нет | Внутри кого стоит, под нынешним именем; нет — стоит сам |
| `description` | object (поля — в Def, отпечаток 3ffc) | нет | Описание полиса; нет — не записано |
| `ownerApp` | string | нет | Приложение, которое ведёт полис, — имя из listApps: меняют полис и его дела только из него. Нет — не назван, меняют из любого: от родителя хозяин не переходит |
| `enrollmentOpen` | boolean | нет | Набор открыт: в участники вступают сами; нет — закрыт, добавляет организатор или приложение-хозяин |
| `closed` | object (поля — в Def, отпечаток 53c1) | нет | Полис закрыт вместе со своим проектом: когда и почему; нет — открыт |
| `since` | integer | да | Время регистрации |
| `happened` | object (поля — в Def, отпечаток c131) | нет | Когда это случилось, если записали позже: `at` — день записи; нет — в день записи и случилось |
| `leader` | object (поля — в Def, отпечаток 9a36) | да | Человек |
| `voicePath` | object (поля — в Def, отпечаток aaf0) | нет | Как здесь получают голос; нет — не записано |
| `members` | object[] (поля — в Def, отпечаток 3472) | да | Свои члены полиса, без людей вложенных |
| `departments` | object[] (поля — в Def, отпечаток 6533) | нет | Подразделения прямо в этом полисе, по дню заведения; поля нет — это проект, внутри него их не бывает |
| `companies` | object[] (поля — в Def, отпечаток 6533) | нет | Компании прямо в этом полисе, по дню заведения, видны и без `nested`; поля нет — это подразделение или проект, внутри них компаний не бывает |
| `inside` | object[] (поля — в Def, отпечаток f999) | да | Полисы внутри на любой глубине: родитель раньше своих |
