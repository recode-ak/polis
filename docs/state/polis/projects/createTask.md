<!-- dmg-core docs gen — не править -->

# Поставить задачу

Вид: UC (`useCase`) · id: `polis/projects/createTask` · открыт человеку

Ставит задачу в «Текущие» полиса или в его открытую цель, goalId, — но не в сданную, — и говорит, кому её делать: assigneeId — назначает исполнителя сразу; personIds — называет список, и задача ждёт, кто из него возьмёт сам, takeTask. Назвать можно члена полиса, его участника и себя; нужно ровно одно из двух. Не назвать никого может только агент по поручению человека: такую задачу ведёт он сам; остальным — TASK_PEOPLE_ABSENT. Ставит любой член полиса. Срок можно назвать и прошедший, нет — не назван. Id можно дать свой: тогда повтор после обрыва ответит TASK_ID_TAKEN, а второй задачи не появится. Прав руководителю цели её задачи не дают, в проценте и приёмке цели не участвуют, но с открытой её не закрыть. Закрытый полис задач не берёт. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/task/uc/create-task.uc.ts`, `backend/projects/src/task/uc/create-task.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Полис открыт](../polis/polis.md#polisOpen), [Меняет приложение-хозяин или агент](../polis/polis.md#sentByOwnerOrAgent), [Агент людей не зовёт](project.md#agentAlone), [Названа цель, а не проект](project.md#goalNotProject), [Цель не ждёт приёмки](project.md#goalNotSubmitted), [Цель открыта](project.md#goalOpen), [Названные — члены или участники полиса](task.md#assigneeIsHere), [Цель стоит в полисе задачи](task.md#goalIsHere), [Id свободен](task.md#idFree), [Сказано, кому поручить](task.md#peopleNamed)
- → Публикует: [Задача поставлена](events.md#task/created), [Задача досталась человеку](events.md#task/opened)
- → Отказывает ошибкой: [Полис закрыт](../polis/errors.md#polis/POLIS_CLOSED), [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Вложенная цель не в том состоянии](errors.md#project/PROJECT_GOAL_WRONG_STATE), [У проекта свой полис](errors.md#project/PROJECT_HAS_OWN_POLIS), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Цель стоит в другом полисе](errors.md#task/TASK_GOAL_ELSEWHERE), [Id занят](errors.md#task/TASK_ID_TAKEN), [Не сказано, кому поручить](errors.md#task/TASK_PEOPLE_ABSENT), [Человека нет в полисе](errors.md#task/TASK_PERSON_NOT_HERE)
- → Работает с агрегатом: [Задача](task.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canCreate` — Член полиса; отказ: «Поставить задачу может только член полиса: участник и посторонний — нет. Кто член, скажет getPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | нет | Id новой задачи от приложения; нет — даст сервер |
| `polisId` | string (uuid) | да | Идентификатор полиса, где стоит задача |
| `goalId` | string (uuid) | нет | Цель этого полиса; нет — в «Текущие» |
| `text` | string | да | Что сделать |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД, можно и прошедший; нет — не назван |
| `assigneeId` | string (uuid) | нет | Кого назначить исполнителем; нет — назван personIds |
| `personIds` | string (uuid)[] | нет | Список вместо исполнителя: задача ждёт, кто из них возьмёт; повторы и порядок ничего не значат; нет — назван assigneeId |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |
