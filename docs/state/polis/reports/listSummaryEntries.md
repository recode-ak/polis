<!-- dmg-core docs gen — не править -->

# Записи итога

Вид: UC (`useCase`) · id: `polis/reports/listSummaryEntries` · открыт человеку

Из чего собран итог дня: записи, что в него вошли, и те, что нет, — в том же виде, что в listReports, от ранних к поздним; день — в поясе итога. Слова — нынешние: отчёт исправили после сборки — здесь новый текст, а итог прежний. Стёртых отчётов и скрытой работы нет, поэтому вошедших бывает меньше, чем было.

Код: `platform/domain/src/reports/day-summary/uc/list-summary-entries.uc.ts`, `backend/reports/src/day-summary/uc/list-summary-entries.uc.ts`

## Связи

- → Вызывает UC: [Сделанная работа](../labor/listDoneWork.md), [Список полисов](../polis/listPolises.md), [Дела под управлением](../projects/listDeals.md), [Выполненные поручения](../projects/listDoneTasks.md), [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проекта нет](../projects/errors.md#project/PROJECT_NOT_FOUND), [Итога нет](errors.md#daySummary/DAY_SUMMARY_NOT_FOUND)
- → Работает с агрегатом: [Итог дня](daySummary.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `summaryId` | string (uuid) | да | Идентификатор итога |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `entered` | object[] (поля — в Def, отпечаток 23c0) | да | Вошли в итог, и через итоги под ним; дело передали другому — запись всё равно здесь | внутри: чувствительное |
| `missed` | object[] (поля — в Def, отпечаток 23c0) | да | Не вошли: того же промежутка, сейчас стоят здесь или внутри, но опоздали, пришли с переданной целью, не поместились или уступили рассказу приложения | внутри: чувствительное |
