<!-- dmg-core docs gen — не править -->

# Изменить проект

Вид: UC (`useCase`) · id: `polis/projects/changeProject` · открыт человеку

Меняет имя, результат, заказчика или срок проекта; чего не назвать, то прежнее, null снимает заказчика (проект для себя) или срок. Причина обязательна. Прежнее имя остаётся за проектом: другой его не возьмёт. Прежний заказчик остаётся в истории и у прежних приёмок, новый — у следующих. Первый срок и день правки результата видны в проекте. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.

Код: `platform/domain/src/projects/project/uc/change-project.uc.ts`, `backend/projects/src/project/uc/change-project.uc.ts`

## Связи

- → Вызывает UC: [Компания](../polis/getPolis.md)
- → Проверяет правило: [Имя свободно в компании](project.md#nameFree)
- → Отказывает ошибкой: [Компании нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canLead` — Руководитель компании; отказ: «Это может только руководитель.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | нет | Новое имя проекта; нет — прежнее |
| `result` | string | нет | Новый результат проекта; нет — прежний |
| `customer` | string \| null | нет | Новый заказчик; null — проект для себя; нет — прежний |
| `due` | string \| null | нет | Новый срок проекта, день в виде ГГГГ-ММ-ДД; null — снять срок; нет — прежний |
| `reason` | string | да | Причина |

### `output`

_Полей нет._
