<!-- dmg-core docs gen — не править -->

# Проект

Вид: Агрегат (`aggregate`) · id: `polis/projects/project`

Дело компании: результат, кто ведёт, стадии и их приёмка, чем закончено. Всё следует из записей истории; записи только добавляются, ни проект, ни стадия не удаляются.

Код: `platform/domain/src/projects/project/project.ar.ts`

## Связи

- ← Работает с агрегатом: [Принять стадию](acceptStage.md), [Добавить стадию](addStage.md), [Сменить руководителя проекта](assignManager.md), [Изменить проект](changeProject.md), [Изменить стадию](changeStage.md), [Закрыть проект выполненным](completeProject.md), [Исправить свои слова](correctWords.md), [Завести проект](createProject.md), [Проект](getProject.md), [История проекта](getProjectHistory.md), [Открытые проекты](listOpenProjects.md), [Проекты компании](listProjects.md), [Перенести срок стадии](moveStageDue.md), [Убрать стадию](removeStage.md), [Вернуть стадию](returnStage.md), [Разделить стадию](splitStage.md), [Начать стадию](startStage.md), [Остановить проект](stopProject.md), [Сдать стадию](submitStage.md)

## Состав

| Вид | Узлов |
|---|---|
| Доменное правило | 2 |
| [Событие](events.md) | 15 |
| [Ошибка](errors.md) | 12 |

## Доменное правило

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="managerIsMember"></a>Руководитель проекта — член компании `polis/projects/project/managerIsMember` | Вести проект может любой член компании, с голосом или без; посторонний — нет. |  | → Отказывает ошибкой: [Вести проект может только член компании](errors.md#project/PROJECT_MANAGER_NOT_MEMBER)<br>← Проверяет правило: [Сменить руководителя проекта](assignManager.md), [Завести проект](createProject.md) |
| <a id="nameFree"></a>Имя свободно в компании `polis/projects/project/nameFree` | Имени нет и не было ни у одного другого проекта этой компании, и у закрытого; регистр и лишние пробелы не в счёт. У проектов других компаний имя может быть таким же. |  | → Отказывает ошибкой: [Имя занято](errors.md#project/PROJECT_NAME_TAKEN)<br>← Проверяет правило: [Изменить проект](changeProject.md), [Завести проект](createProject.md) |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `polisId` | string (uuid) | да | Идентификатор компании |
| `records` | array (поля — в Def, отпечаток 12fe) | да | История проекта: записи только добавляются |

Незнакомые поля — отказ.
