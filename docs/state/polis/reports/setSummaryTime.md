<!-- dmg-core docs gen — не править -->

# Назвать час итога дня

Вид: UC (`useCase`) · id: `polis/reports/setSummaryTime` · открыт человеку

Организатор компании называет час и пояс, в которые у неё собирают итог дня. Час один на всё, что внутри: подразделения, проекты, цели; вложенная компания называет свой. У компании назван хозяин — только из этого приложения. Первый промежуток после смены короче суток: он идёт от прежней границы до нового часа. Повтор с теми же часом и поясом — COMPANY_DAY_TIME_SAME. Нынешний час скажет getSummaryTime.

Код: `platform/domain/src/reports/company-day/uc/set-summary-time.uc.ts`, `backend/reports/src/company-day/uc/set-summary-time.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Компания открыта](../polis/polis.md#timeOfOpen), [Называет приложение-хозяин](../polis/polis.md#timeSentByOwner), [Час — у компании](companyDay.md#timeOfCompany)
- → Отказывает ошибкой: [Полис закрыт](../polis/errors.md#polis/POLIS_CLOSED), [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Полис — не компания](errors.md#companyDay/COMPANY_DAY_NOT_COMPANY), [Час уже такой](errors.md#companyDay/COMPANY_DAY_TIME_SAME)
- → Работает с агрегатом: [День компании](companyDay.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canSetTime` — Организатор компании; отказ: «Назвать час итога дня может только организатор компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор компании |
| `hour` | integer | да | Час, когда собирают итог дня, 0–23 |
| `timeZone` | string | да | Часовой пояс этого часа, имя из базы IANA: Asia/Oral |

Незнакомые поля — отказ.

### `output`

_Полей нет._
