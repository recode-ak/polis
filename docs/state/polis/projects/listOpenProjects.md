<!-- dmg-core docs gen — не править -->

# Открытые проекты

Вид: UC (`useCase`) · id: `polis/projects/listOpenProjects`

Открытые проекты всех компаний и то, как их назвать: «компания/проект» по нынешним именам, — и стадии, которые ещё не приняты.

Код: `platform/domain/src/projects/project/uc/list-open-projects.uc.ts`, `backend/projects/src/project/uc/list-open-projects.uc.ts`

## Связи

- → Вызывает UC: [Список компаний](../polis/listPolises.md)
- → Работает с агрегатом: [Проект](project.md)
- ← Вызывает UC: [Принять часть сессии](../artifacts/acceptSessionPart.md)

## Свойства

- `type`: query
- `callers`: user, system
- `policy`: без ограничений

### `input`

_Полей нет._

Незнакомые поля — отказ.

### `output`

Массив:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `address` | string | да | Как назвать проект: «компания/проект» |
| `stages` | object[] (поля — в Def, отпечаток af13) | да | Непринятые стадии по порядку плана |
