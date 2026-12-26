<!-- dmg-core docs gen — не править -->

# Изменить описание компании

Вид: UC (`useCase`) · id: `polis/polis/describePolis` · открыт человеку

Записывает новое описание. Действует со дня записи; прежнее, день и автор остаются в истории и видны всем.

Код: `platform/domain/src/polis/polis/uc/describe-polis.uc.ts`, `backend/polis/src/polis/uc/describe-polis.uc.ts`

## Связи

- → Проверяет правило: [Меняет приложение-хозяин](polis.md#sentByOwner)
- → Публикует: [Описание записано](events.md#polis/described)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Описание уже такое](errors.md#polis/POLIS_DESCRIPTION_SAME), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](errors.md#polis/POLIS_OWNER_APP_OTHER)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `description` | string | да | Описание компании |

Незнакомые поля — отказ.

### `output`

_Полей нет._
