<!-- dmg-core docs gen — не править -->

# Выполненные поручения

Вид: UC (`useCase`) · id: `polis/projects/listDoneTasks`

Поручения, которые люди закрыли выполненными за промежуток, со словами о сделанном: полиса — те, что закрыты в нём, цели — из всех полисов, где она стояла, или человека — где он исполнитель, во всех полисах. Отменённых, ставших целью и задач приложений нет.

Код: `platform/domain/src/projects/task/uc/list-done-tasks.uc.ts`, `backend/projects/src/task/uc/list-done-tasks.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Задача](task.md)
- ← Вызывает UC: [Что сделал человек за дни](../reports/listPersonReports.md), [Что сделано за дни](../reports/listReports.md)

## Свойства

- `type`: query
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | нет | Полис, где закрыли; нет — названы goalId или personId |
| `goalId` | string (uuid) | нет | Цель; нет — названы polisId или personId |
| `personId` | string (uuid) | нет | Исполнитель; незнакомый — просто без поручений; нет — названы polisId или goalId |
| `from` | integer | да | С какого мига закрыты, включительно |
| `to` | integer | да | До какого мига закрыты, не включая его |

Незнакомые поля — отказ.

### `output`

Массив:

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `taskId` | string (uuid) | да | Идентификатор сущности |  |
| `text` | string | да | Что сделать |  |
| `polisId` | string (uuid) | да | Идентификатор полиса, где стоит задача |  |
| `goal` | object (поля — в Def, отпечаток 8a60) | нет | Цель, в которой задача; нет — была в «Текущих» |  |
| `assigneeId` | string (uuid) | нет | Исполнитель; нет — закрыли, пока никто не взял |  |
| `closed` | object (поля — в Def, отпечаток babc) | да | Кто и когда закрыл и что сказал о сделанном | внутри: чувствительное |
