<!-- dmg-core docs gen — не править -->

# Открытые проекты

Вид: UC (`useCase`) · id: `polis/projects/listOpenProjects`

Открытые проекты всех компаний и то, как их назвать: «компания/проект» по нынешним именам, вложенная цель — своей строкой, «компания/проект/цель» на любую глубину.

Код: `platform/domain/src/projects/project/uc/list-open-projects.uc.ts`, `backend/projects/src/project/uc/list-open-projects.uc.ts`

## Связи

- → Вызывает UC: [Список полисов](../polis/listPolises.md)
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
| `address` | string | да | Как назвать проект: «компания/проект», вложенную цель — с именами всех внешних: «компания/проект/цель» |
| `stages` | object[] (поля — в Def, отпечаток 5b2a) | да | Прежние стадии: всегда пусто, для прежних тегов |
