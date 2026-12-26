<!-- dmg-core docs gen — не править -->

# Выйти из компании

Вид: UC (`useCase`) · id: `polis/polis/leavePolis` · открыт человеку

Вызывающий выходит сам, согласие не нужно; причина — по желанию. Уходит и голос, и место среди организаторов. Руководитель сначала передаёт руководство другому организатору. Имя, даты и основания остаются в истории и видны всем.

Код: `platform/domain/src/polis/polis/uc/leave-polis.uc.ts`, `backend/polis/src/polis/uc/leave-polis.uc.ts`

## Связи

- → Публикует: [Человек вышел](events.md#polis/left)
- → Отказывает ошибкой: [Руководитель не может выйти](errors.md#polis/POLIS_LEADER_CANNOT_LEAVE), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [Полис](polis.md)
- ← Выполняет: [Член с голосом](../membership/index.md#withVoice), [Член без голоса](../membership/index.md#withoutVoice)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canLeave` — Член компании; отказ: «Не член компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `basis` | string | нет | Основание |

Незнакомые поля — отказ.

### `output`

_Полей нет._
