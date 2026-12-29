<!-- dmg-core docs gen — не править -->

# Час итога дня

Вид: UC (`useCase`) · id: `polis/reports/getSummaryTime` · открыт человеку

В котором часу и по какому поясу собирают итог дня: у компании, внутри которой стоит названный полис, или у него самого, если компания — он. Компания часа не называла — действует 5:00 по Asia/Oral, и named нет.

Код: `platform/domain/src/reports/company-day/uc/get-summary-time.uc.ts`, `backend/reports/src/company-day/uc/get-summary-time.uc.ts`

## Связи

- → Вызывает UC: [Список полисов](../polis/listPolises.md), [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [День компании](companyDay.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Любой полис: компания, подразделение или проект |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `company` | object (поля — в Def, отпечаток 6f97) | да | Чей это час: ближайшая компания, считая сам полис |
| `hour` | integer | да | Час, когда собирают итог дня, 0–23 |
| `timeZone` | string | да | Часовой пояс этого часа, имя из базы IANA: Asia/Oral |
| `named` | object (поля — в Def, отпечаток 05e0) | нет | Кто и когда назвал час; нет — не называли |
| `next` | integer | да | Миг, которого ждёт следующий итог; сам он появляется позже: его ещё собирают |
