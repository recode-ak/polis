<!-- dmg-core docs gen — не править -->

# Компания

Вид: UC (`useCase`) · id: `polis/polis/getPolis` · открыт человеку

Компания сейчас: руководитель, описание и путь к голосу с днём, с которого действуют, члены и день, с которого у них голос и с которого они организаторы. Организаторы ведут компанию наравне с руководителем, он среди них всегда. Описания или пути нет в ответе — компания их не записала. Находится и по прежнему имени.

Код: `platform/domain/src/polis/polis/uc/get-polis.uc.ts`, `backend/polis/src/polis/uc/get-polis.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Компании нет](errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [Компания](polis.md)
- ← Вызывает UC: [Принять стадию](../projects/acceptStage.md), [Добавить стадию](../projects/addStage.md), [Сменить руководителя проекта](../projects/assignManager.md), [Изменить проект](../projects/changeProject.md), [Изменить стадию](../projects/changeStage.md), [Закрыть проект выполненным](../projects/completeProject.md), [Завести проект](../projects/createProject.md), [Проект](../projects/getProject.md), [Проекты компании](../projects/listProjects.md), [Перенести срок стадии](../projects/moveStageDue.md), [Убрать стадию](../projects/removeStage.md), [Вернуть стадию](../projects/returnStage.md), [Разделить стадию](../projects/splitStage.md), [Начать стадию](../projects/startStage.md), [Остановить проект](../projects/stopProject.md), [Сдать стадию](../projects/submitStage.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

Вариант 1:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |

Незнакомые поля — отказ.

Вариант 2:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `name` | string | да | Имя компании |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя компании |
| `description` | object (поля — в Def, отпечаток 3ffc) | нет | Описание компании; нет — не записано |
| `since` | integer | да | Время регистрации |
| `leader` | object (поля — в Def, отпечаток 9a36) | да | Человек |
| `voicePath` | object (поля — в Def, отпечаток aaf0) | нет | Как здесь получают голос; нет — не записано |
| `members` | object[] (поля — в Def, отпечаток 3472) | да | Члены компании |
