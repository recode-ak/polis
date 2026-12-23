<!-- dmg-core docs gen — не править -->

# Закрыть проект выполненным

Вид: UC (`useCase`) · id: `polis/projects/completeProject` · открыт человеку

Закрывает проект насовсем, когда в плане есть стадии и приняты все; убранные и разделённые видны рядом. Открыть снова нельзя: после закрытия исправляют только слова записей. Имя остаётся за проектом, репозитории свободны. День и автор видны всем и остаются в истории.

Код: `platform/domain/src/projects/project/uc/complete-project.uc.ts`, `backend/projects/src/project/uc/complete-project.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Публикует: [Проект выполнен](events.md#project/completed)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Приняты не все стадии](errors.md#project/PROJECT_STAGES_NOT_ACCEPTED)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canLead` — Руководитель компании; отказ: «Это может только руководитель этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |

Незнакомые поля — отказ.

### `output`

_Полей нет._
