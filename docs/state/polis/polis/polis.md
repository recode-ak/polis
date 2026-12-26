<!-- dmg-core docs gen — не править -->

# Полис

Вид: Агрегат (`aggregate`) · id: `polis/polis/polis`

Компания, проект-полис или подразделение как сейчас: вид, внутри кого стоит, имя и прежние имена, описание, путь к голосу, приложение-хозяин, руководитель, члены, их голос и место среди организаторов; участники с периодами и итогом, открыт ли набор, закрыт ли сам. Каждая перемена — ещё и событие: из них — история.

Код: `platform/domain/src/polis/polis/polis.ar.ts`

## Связи

- ← Работает с агрегатом: [Принять человека](acceptMember.md), [Взять в организаторы](addOrganizer.md), [Добавить участника](addParticipant.md), [Сменить руководителя](changeLeader.md), [Закрыть набор](closeEnrollment.md), [Закрыть полис вслед за проектом](closePolis.md), [Исправить основание](correctBasis.md), [Изменить описание компании](describePolis.md), [Прекратить участие](endParticipation.md), [Войти из родителя](enterPolis.md), [Исключить](excludeMember.md), [Завести полис внутри](foundPolis.md), [Участники полиса](getParticipants.md), [Полис](getPolis.md), [Дать голос](grantVoice.md), [Вступить в участники](joinPolis.md), [Уйти из участников](leaveParticipation.md), [Выйти из компании](leavePolis.md), [Список полисов](listPolises.md), [Открыть набор](openEnrollment.md), [Зарегистрировать компанию](registerPolis.md), [Вывести из организаторов](removeOrganizer.md), [Сменить имя компании](renamePolis.md), [Снять голос](revokeVoice.md), [Назвать итог](setOutcome.md), [Назвать хозяина](setOwnerApp.md), [Записать путь к голосу](setVoicePath.md)

## Состав

| Вид | Узлов |
|---|---|
| Доменное правило | 8 |
| [Событие](events.md) | 24 |
| [Ошибка](errors.md) | 34 |

## Доменное правило

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="idFree"></a>Id свободен `polis/polis/polis/idFree` | С названным id ещё нет ни полиса, ни проекта: история ищет по одному id. |  | → Отказывает ошибкой: [Id занят](errors.md#polis/POLIS_ID_TAKEN)<br>← Проверяет правило: [Завести полис внутри](foundPolis.md) |
| <a id="nameFree"></a>Имя свободно `polis/polis/polis/nameFree` | Имени нет и не было ни у одного другого полиса внутри того же родителя, у компании, что стоит сама, — ни у одной такой же; регистр и лишние пробелы не в счёт. |  | → Отказывает ошибкой: [Имя занято](errors.md#polis/POLIS_NAME_TAKEN)<br>← Проверяет правило: [Завести полис внутри](foundPolis.md), [Зарегистрировать компанию](registerPolis.md), [Сменить имя компании](renamePolis.md) |
| <a id="parentOpen"></a>Полис открыт `polis/polis/polis/parentOpen` | Внутри закрытого полиса новый не заводят. |  | → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED)<br>← Проверяет правило: [Завести полис внутри](foundPolis.md) |
| <a id="personKnown"></a>Человека знает сервис людей `polis/polis/polis/personKnown` | Действие касается только тех, кого сервис людей знает. |  | → Отказывает ошибкой: [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN)<br>← Проверяет правило: [Принять человека](acceptMember.md), [Добавить участника](addParticipant.md), [Завести полис внутри](foundPolis.md), [Зарегистрировать компанию](registerPolis.md) |
| <a id="placeAllowed"></a>Место подходит виду `polis/polis/polis/placeAllowed` | Проект стоит внутри любого полиса, компания и подразделение — только внутри компании. |  | → Отказывает ошибкой: [Здесь такой полис не заводится](errors.md#polis/POLIS_PLACE_FORBIDDEN)<br>← Проверяет правило: [Завести полис внутри](foundPolis.md) |
| <a id="polisOpen"></a>Полис открыт `polis/polis/polis/polisOpen` | В закрытый полис дел не заводят и не передают. |  | → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED)<br>← Проверяет правило: [Завести проект](../projects/createProject.md), [Передать цель](../projects/transferProject.md) |
| <a id="sentByOwner"></a>Меняет приложение-хозяин `polis/polis/polis/sentByOwner` | Полис меняют только из приложения, которое его ведёт, и командой `polis`; хозяин не назван — из любого. |  | → Отказывает ошибкой: [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)<br>← Проверяет правило: [Принять человека](acceptMember.md), [Взять в организаторы](addOrganizer.md), [Добавить участника](addParticipant.md), [Сменить руководителя](changeLeader.md), [Закрыть набор](closeEnrollment.md), [Изменить описание компании](describePolis.md), [Прекратить участие](endParticipation.md), [Войти из родителя](enterPolis.md), [Исключить](excludeMember.md), [Завести полис внутри](foundPolis.md), [Дать голос](grantVoice.md), [Вступить в участники](joinPolis.md), [Открыть набор](openEnrollment.md), [Вывести из организаторов](removeOrganizer.md), [Сменить имя компании](renamePolis.md), [Снять голос](revokeVoice.md), [Назвать итог](setOutcome.md), [Записать путь к голосу](setVoicePath.md) |
| <a id="sentByPolisOwner"></a>Меняет приложение-хозяин `polis/polis/polis/sentByPolisOwner` | Дело меняют только из приложения, которое ведёт управляющий им полис, и командой `polis`; заводят, передают и дают цели свой полис — где оно стоит. Хозяин не назван — из любого. |  | → Отказывает ошибкой: [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)<br>← Проверяет правило: [Принять стадию](../projects/acceptStage.md), [Добавить стадию](../projects/addStage.md), [Назвать, сменить или снять принимающего](../projects/assignAcceptor.md), [Сменить руководителя цели](../projects/assignManager.md), [Отменить проект](../projects/cancelProject.md), [Изменить проект](../projects/changeProject.md), [Изменить стадию](../projects/changeStage.md), [Закрыть проект выполненным](../projects/completeProject.md), [Завести проект](../projects/createProject.md), [Дать цели свой полис](../projects/giveOwnPolis.md), [Перенести срок стадии](../projects/moveStageDue.md), [Убрать стадию](../projects/removeStage.md), [Вернуть стадию](../projects/returnStage.md), [Разделить стадию](../projects/splitStage.md), [Начать стадию](../projects/startStage.md), [Остановить проект](../projects/stopProject.md), [Сдать стадию](../projects/submitStage.md), [Передать цель](../projects/transferProject.md) |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `kind` | "project" \| "department" \| "company" | нет | Вид полиса; нет — компания, что стоит сама |
| `parentId` | string (uuid) | нет | Внутри кого стоит; нет — стоит сам |
| `name` | string | да | Имя компании |
| `formerNames` | string[] | да | Прежние имена, от старого к новому: сосед у того же родителя их не возьмёт |
| `description` | object (поля — в Def, отпечаток 5975) | нет | Описание компании; нет — не записано |
| `voicePath` | object (поля — в Def, отпечаток 42a5) | нет | Как здесь получают голос; нет — не записано |
| `ownerApp` | string | нет | Приложение, которое ведёт полис, — имя из listApps: меняют полис и его дела только из него. Нет — не назван, меняют из любого: от родителя хозяин не переходит |
| `leaderId` | string (uuid) | да | Идентификатор руководителя |
| `members` | object[] (поля — в Def, отпечаток 6ba2) | да | Члены в порядке вступления, руководитель среди них |
| `participants` | object[] (поля — в Def, отпечаток 8605) | нет | Участники, и ушедшие, в порядке первого прихода; нет — никого не было |
| `enrollmentOpen` | boolean | нет | Набор открыт: в участники вступают сами; нет — закрыт, добавляет организатор или приложение-хозяин |
| `closed` | object (поля — в Def, отпечаток 9d75) | нет | Закрыт вместе со своим проектом; нет — открыт |
| `lastRecord` | integer | да | Номер последней записи в истории |

Незнакомые поля — отказ.
