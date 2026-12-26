<!-- dmg-core docs gen — не править -->

# Список полисов

Вид: UC (`useCase`) · id: `polis/polis/listPolises` · открыт человеку

Все компании, проекты-полисы и подразделения в порядке заведения: имя, вид, внутри кого стоит, день заведения, руководитель, приложение-хозяин, сколько своих членов с голосом и без — людей вложенных в счёте нет.

Код: `platform/domain/src/polis/polis/uc/list-polises.uc.ts`, `backend/polis/src/polis/uc/list-polises.uc.ts`

## Связи

- → Вызывает UC: [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Работает с агрегатом: [Полис](polis.md)
- ← Вызывает UC: [Открытые проекты](../projects/listOpenProjects.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

_Полей нет._

Незнакомые поля — отказ.

### `output`

Массив:

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя компании |
| `kind` | string | да | Вид полиса: company — компания, project — проект-полис, department — подразделение; могут появиться новые |
| `parentId` | string (uuid) | нет | Внутри кого стоит; нет — стоит сам |
| `ownerApp` | string | нет | Приложение, которое ведёт полис, — имя из listApps; прав не даёт. Нет — не назван: от родителя он не переходит |
| `since` | integer | да | Время регистрации |
| `leader` | object (поля — в Def, отпечаток 9a36) | да | Человек |
| `withVoice` | integer | да | Сколько членов с голосом |
| `withoutVoice` | integer | да | Сколько членов без голоса |
