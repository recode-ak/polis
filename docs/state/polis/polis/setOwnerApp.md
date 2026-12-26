<!-- dmg-core docs gen — не править -->

# Назвать хозяина

Вид: UC (`useCase`) · id: `polis/polis/setOwnerApp` · открыт человеку

Называет приложение, которое ведёт полис, или меняет его на другое; имя — из listApps. Может любой организатор, причина обязательна. Прав хозяин не даёт и к вложенным полисам не переходит. Снять его совсем нельзя. Прежний хозяин, новый, причина, день и автор видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/set-owner-app.uc.ts`, `backend/polis/src/polis/uc/set-owner-app.uc.ts`

## Связи

- → Публикует: [Назван хозяин](events.md#polis/ownerAppSet)
- → Отказывает ошибкой: [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Хозяин уже этот](errors.md#polis/POLIS_OWNER_APP_SAME)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `ownerApp` | "polis" \| "open-users" \| "open-school" \| "u7-dev" | да | Имя приложения из списка |
| `basis` | string | да | Основание |

Незнакомые поля — отказ.

### `output`

_Полей нет._
