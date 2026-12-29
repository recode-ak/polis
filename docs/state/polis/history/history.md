<!-- dmg-core docs gen — не править -->

# История

Вид: Агрегат (`aggregate`) · id: `polis/history/history`

Записи одной компании, одного проекта или одной задачи по порядку. Это события объекта: сама история ничего не меняет, id у неё — его.

Код: `platform/domain/src/history/history/history.ar.ts`

## Связи

- ← Работает с агрегатом: [История](getHistory.md)

## Состав

| Вид | Узлов |
|---|---|
| [Ошибка](errors.md) | 1 |

## Свойства

### `state`

Вариант 1:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `object` | "polis" | да | Чья история |
| `records` | object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object[] (поля — в Def, отпечаток 8654) | да | Записи по порядку |

Вариант 2:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `object` | "project" | да | Чья история |
| `records` | object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object[] (поля — в Def, отпечаток f5fd) | да | Записи по порядку |

Вариант 3:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `object` | "task" | да | Чья история |
| `records` | object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object \| object[] (поля — в Def, отпечаток 03db) | да | Записи по порядку |
