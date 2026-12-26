<!-- dmg-core docs gen — не править -->

# Сменить имя компании

Вид: UC (`useCase`) · id: `polis/polis/renamePolis` · открыт человеку

Даёт компании новое имя. Прежнее остаётся за ней: сосед — другая компания, а у полиса внутри — другой полис того же родителя — его не возьмёт, а сама она может вернуть. Прежнее имя, день и автор видны всем в истории.

Код: `platform/domain/src/polis/polis/uc/rename-polis.uc.ts`, `backend/polis/src/polis/uc/rename-polis.uc.ts`

## Связи

- → Проверяет правило: [Имя свободно](polis.md#nameFree), [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Компания переименована](events.md#polis/renamed)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Имя уже такое](errors.md#polis/POLIS_NAME_SAME), [Имя занято](errors.md#polis/POLIS_NAME_TAKEN), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя компании |

Незнакомые поля — отказ.

### `output`

_Полей нет._
