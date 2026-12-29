<!-- dmg-core docs gen — не править -->

# Дела под управлением

Вид: UC (`useCase`) · id: `polis/projects/listDeals`

Дела с их нынешним именем, обещанным результатом, управляющим полисом и именами стадий, ушедших из плана тоже. Полиса, polisId, — все, которыми управляет он: открытые, закрытые и закрытые сменой его вида; проекты со своим полисом, стоящие в нём, — не его. Незнакомых дел и полиса в ответе просто нет.

Код: `platform/domain/src/projects/project/uc/list-deals.uc.ts`, `backend/projects/src/project/uc/list-deals.uc.ts`

## Связи

- → Работает с агрегатом: [Проект](project.md)
- ← Вызывает UC: [Что сделано по проекту](../labor/getProjectWork.md), [Собрать итоги дня](../reports/index.md#collectDaySummaries), [Метка отчётности](../reports/getReportingMark.md), [Итоги дней](../reports/listDaySummaries.md), [Что сделал человек за дни](../reports/listPersonReports.md), [Что сделано за дни](../reports/listReports.md), [Записи итога](../reports/listSummaryEntries.md), [Пометить для отчётности](../reports/setReportingMark.md)

## Свойства

- `type`: query
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | нет | Дела, которыми управляет этот полис; нет — названы polisIds или projectIds |
| `polisIds` | string (uuid)[] | нет | Дела, которыми управляют эти полисы; нет — названы polisId или projectIds |
| `projectIds` | string (uuid)[] | нет | Эти дела; нет — названы polisId или polisIds |

Незнакомые поля — отказ.

### `output`

Массив:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя проекта |
| `result` | string | нет | Результат, который дело обещало |
| `polisId` | string (uuid) | да | Кто управляет делом сейчас: свой полис дела, а нет его — тот, где цель стоит |
| `goalId` | string (uuid) | нет | Цель, внутри которой прямо стоит эта; нет — верхняя |
| `stages` | object[] (поля — в Def, отпечаток 2db9) | да | Стадии плана по порядку, затем ушедшие из него |
| `ownPolisId` | string (uuid) | нет | Свой полис: это дело — он сам, а не цель в нём; нет — цель |
| `due` | string (date) | нет | Срок, день в виде ГГГГ-ММ-ДД; нет — не назван |
| `stageCount` | object (поля — в Def, отпечаток a59b) | нет | Сколько стадий принято; нет — стадий в плане нет |
| `goals` | object (поля — в Def, отпечаток d96b) | нет | Счёт прямых вложенных; нет — внутри их не заводили |
| `closed` | true | нет | Дело закрыто, чем бы ни кончилось; нет — открыто |
