<!-- dmg-core docs gen — не править -->

# Метка отчётности

Вид: UC (`useCase`) · id: `polis/reports/getReportingMark` · открыт человеку

Какая метка действует на дело или полис и где она стоит: своя, а нет её — ближайшая снаружи, и над компанией тоже. Помеченное polis за итогом дня не читает: итог там — присланное приложением. Пустой ответ — не помечено.

Код: `platform/domain/src/reports/reporting-mark/uc/get-reporting-mark.uc.ts`, `backend/reports/src/reporting-mark/uc/get-reporting-mark.uc.ts`

## Связи

- → Вызывает UC: [Список полисов](../polis/listPolises.md), [Дела под управлением](../projects/listDeals.md), [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проекта нет](../projects/errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Метка отчётности](reportingMark.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | нет | Метка этого полиса; нет — назван goalId |
| `goalId` | string (uuid) | нет | Метка этой цели или проекта; нет — назван polisId |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `active` | object (поля — в Def, отпечаток 8860) | нет | Действующая метка; нет — не помечено |
