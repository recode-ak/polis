<!-- dmg-core docs gen — не править -->

# Записать отчёт приложения

Вид: UC (`useCase`) · id: `polis/reports/recordAppReport` · открыт человеку

Приложение, которое ведёт полис, записывает, что сделано за день: к полису или к его цели, goalId. personId — о труде одного человека; без него отчёт общий, и в people можно назвать строки о людях. Состоят ли они в полисе, не проверяется. Зовёт его приложение само, без человека и со своей подписью: имя берётся из неё; прочим — ACCESS_DENIED. Id даёт приложение, поэтому повтор безопасен: всё то же — recorded: false, и второй записи нет, хотя бы дело с тех пор закрыли. В закрытой цели и в закрытом полисе пишут за день не позже следующего после закрытия. Исправить слова — reviseReport, стереть — eraseReport. Отчёт увидят все: секретов и чужих тайн не писать.

Код: `platform/domain/src/reports/report/uc/record-app-report.uc.ts`, `backend/reports/src/report/uc/record-app-report.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md), [Проект](../projects/getProject.md)
- → Проверяет правило: [Названа цель, а не проект](../projects/project.md#reportGoalNotProject), [День не позже годного](report.md#dayNotLate), [Цель стоит в полисе отчёта](report.md#goalIsHere)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [У проекта свой полис](../projects/errors.md#project/PROJECT_HAS_OWN_POLIS), [Проекта нет](../projects/errors.md#project/PROJECT_NOT_FOUND), [День позже годного](errors.md#report/REPORT_DAY_LATE), [Отчёт стёрт](errors.md#report/REPORT_ERASED), [Цель стоит в другом полисе](errors.md#report/REPORT_GOAL_ELSEWHERE), [Id занят другим отчётом](errors.md#report/REPORT_ID_TAKEN)
- → Работает с агрегатом: [Отчёт](report.md)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `reportId` | string (uuid) | да | Id нового отчёта от клиента: по нему узнаётся повтор, поэтому второй раз шли тот же |  |
| `polisId` | string (uuid) | да | Идентификатор полиса, к которому отчёт |  |
| `goalId` | string (uuid) | нет | Цель этого полиса; нет — отчёт к самому полису |  |
| `day` | string (date) | да | За какой день, ГГГГ-ММ-ДД |  |
| `text` | string | да | Что сделано |  |
| `personId` | string (uuid) | нет | Чей это труд; нет — общий отчёт |  |
| `people` | object[] (поля — в Def, отпечаток 60e4) | нет | Строки о людях в общем отчёте: по одной на человека, до 500 знаков, без переносов и табуляций, порядок сохраняется; состоят ли они в полисе, не проверяется; нет — без строк | чувствительное |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `recorded` | boolean | да | Записан; нет — такой же уже был |
