<!-- dmg-core docs gen — не править -->

# Записать отчёт приложения за неделю

Вид: UC (`useCase`) · id: `polis/reports/recordAppWeek` · открыт человеку

Приложение, которое ведёт полис, кладёт готовый отчёт за неделю: о полисе или о его цели, goalId; с целью можно назвать человека, personId, — тогда отчёт о его труде в ней. Дни называет оно само, from и to включительно; к неделе компании отчёт относят по последнему дню. Начни с главного: первые фразы видны строкой у компании. Зовёт приложение само, без человека и со своей подписью: имя берётся из неё; прочим — ACCESS_DENIED. Id даёт приложение, он общий с отчётами о дне, поэтому повтор безопасен: всё то же — recorded: false, хотя бы дело с тех пор закрыли. Дело закрыли посреди недели — её отчёт примут, следующей — нет. Исправить слова — reviseReport, стереть — eraseReport. Отчёт увидят все: секретов и чужих тайн не писать.

Код: `platform/domain/src/reports/week-report/uc/record-app-week.uc.ts`, `backend/reports/src/week-report/uc/record-app-week.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md), [Проект](../projects/getProject.md)
- → Проверяет правило: [Названа цель, а не проект](../projects/project.md#reportGoalNotProject), [Цель стоит в полисе отчёта](report.md#goalIsHere), [Неделя не позже годной](report.md#weekNotLate)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [У проекта свой полис](../projects/errors.md#project/PROJECT_HAS_OWN_POLIS), [Проекта нет](../projects/errors.md#project/PROJECT_NOT_FOUND), [День позже годного](errors.md#report/REPORT_DAY_LATE), [Отчёт стёрт](errors.md#report/REPORT_ERASED), [Цель стоит в другом полисе](errors.md#report/REPORT_GOAL_ELSEWHERE), [Id занят другим отчётом](errors.md#report/REPORT_ID_TAKEN)
- → Работает с агрегатом: [Присланный отчёт за неделю](weekReport.md)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `reportId` | string (uuid) | да | Id нового отчёта от клиента: по нему узнаётся повтор, поэтому второй раз шли тот же |
| `polisId` | string (uuid) | да | Идентификатор полиса, к которому отчёт |
| `goalId` | string (uuid) | нет | Цель этого полиса; нет — отчёт к самому полису |
| `text` | string | да | Что сделано |
| `personId` | string (uuid) | нет | О чьём труде; только вместе с целью. Нет — общий отчёт |
| `from` | string (date) | да | Первый день недели, ГГГГ-ММ-ДД |
| `to` | string (date) | да | Последний день недели, включительно, ГГГГ-ММ-ДД |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `recorded` | boolean | да | Записан; нет — такой же уже был |
