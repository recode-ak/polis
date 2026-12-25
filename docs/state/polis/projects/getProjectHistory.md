<!-- dmg-core docs gen — не править -->

# История проекта

Вид: UC (`useCase`) · id: `polis/projects/getProjectHistory` · открыт человеку

Записи проекта по порядку: что, когда, кто записал и какими словами; у перемены — и что было до неё. Назван миг — только записи с него: «что изменилось с прошлого раза». Когда начался день, знает клиент. Слова показаны нынешние, прежние — рядом. Срок стадии без причины — его назвали впервые: перенести или снять без неё нельзя. Стадия названа номером: имя — в проекте, у ушедшей из плана — тоже.

Код: `platform/domain/src/projects/project/uc/get-project-history.uc.ts`, `backend/projects/src/project/uc/get-project-history.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `since` | integer | нет | С какого мига, включая его; нет — вся история |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `records` | object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object[] (поля — в Def, отпечаток 1449) | да | Записи по порядку; номера — из полной истории |
