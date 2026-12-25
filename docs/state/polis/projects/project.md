<!-- dmg-core docs gen — не править -->

# Проект

Вид: Агрегат (`aggregate`) · id: `polis/projects/project`

Дело компании: результат, кто ведёт, репозитории, стадии и их приёмка, чем закончено. Всё следует из записей истории; записи только добавляются, ни проект, ни стадия не удаляются.

Код: `platform/domain/src/projects/project/project.ar.ts`

## Связи

- ← Работает с агрегатом: [Принять стадию](acceptStage.md), [Добавить стадию](addStage.md), [Сменить ведущего](assignManager.md), [Изменить проект](changeProject.md), [Изменить стадию](changeStage.md), [Закрыть проект выполненным](completeProject.md), [Подключить репозиторий](connectRepo.md), [Исправить свои слова](correctWords.md), [Завести проект](createProject.md), [Отключить репозиторий](disconnectRepo.md), [Чьи это репозитории](findProjectsByRepos.md), [Проект](getProject.md), [История проекта](getProjectHistory.md), [Открытые проекты](listOpenProjects.md), [Проекты компании](listProjects.md), [Перенести срок стадии](moveStageDue.md), [Убрать стадию](removeStage.md), [Вернуть стадию](returnStage.md), [Разделить стадию](splitStage.md), [Начать стадию](startStage.md), [Остановить проект](stopProject.md), [Сдать стадию](submitStage.md)

## Состав

| Вид | Узлов |
|---|---|
| Доменное правило | 3 |
| [Событие](events.md) | 3 |
| [Ошибка](errors.md) | 14 |

## Доменное правило

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="managerIsMember"></a>Ведущий — член компании `polis/projects/project/managerIsMember` | Вести проект может любой член компании, с голосом или без; посторонний — нет. |  | → Отказывает ошибкой: [Вести проект может только член компании](errors.md#project/PROJECT_MANAGER_NOT_MEMBER)<br>← Проверяет правило: [Сменить ведущего](assignManager.md), [Завести проект](createProject.md) |
| <a id="nameFree"></a>Имя свободно в компании `polis/projects/project/nameFree` | Имени нет и не было ни у одного другого проекта этой компании, и у закрытого; регистр и лишние пробелы не в счёт. У проектов других компаний имя может быть таким же. |  | → Отказывает ошибкой: [Имя занято](errors.md#project/PROJECT_NAME_TAKEN)<br>← Проверяет правило: [Изменить проект](changeProject.md), [Завести проект](createProject.md) |
| <a id="repoFree"></a>Репозиторий свободен `polis/projects/project/repoFree` | Репозитория нет ни у одного другого открытого проекта, какой бы компании он ни был. Отключённый и репозиторий закрытого проекта свободны. |  | → Отказывает ошибкой: [Репозиторий уже у другого проекта](errors.md#project/PROJECT_REPO_TAKEN)<br>← Проверяет правило: [Подключить репозиторий](connectRepo.md) |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `polisId` | string (uuid) | да | Идентификатор компании |
| `records` | array (поля — в Def, отпечаток 1577) | да | История проекта: записи только добавляются |

Незнакомые поля — отказ.
