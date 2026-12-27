<!-- dmg-core docs gen — не править -->

# Записать новый вид полиса

Вид: UC (`useCase`) · id: `polis/polis/setPolisKind`

Меняет вид полиса: проекту — на подразделение или компанию, подразделению — на компанию. Место сверяет с родителем; люди, хозяин и всё, что внутри, не меняются. Автор записи — кто перевёл. Вид уже такой — успех без перемен: так повтор доводит начатое.

Код: `platform/domain/src/polis/polis/uc/set-polis-kind.uc.ts`, `backend/polis/src/polis/uc/set-polis-kind.uc.ts`

## Связи

- → Публикует: [Сменился вид](events.md#polis/kindChanged)
- → Отказывает ошибкой: [Полис закрыт](errors.md#polis/POLIS_CLOSED), [Компания остаётся компанией](errors.md#polis/POLIS_KIND_FINAL), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Здесь такому полису не место](errors.md#polis/POLIS_PLACE_FORBIDDEN)
- → Работает с агрегатом: [Полис](polis.md)
- ← Вызывает UC: [Сменить вид полиса](../projects/changePolisKind.md)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `kind` | "department" \| "company" | да | Новый вид: подразделение или компания |
| `basis` | string | да | Основание |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `changed` | boolean | да | Вид сменился сейчас; false — был уже таким |
