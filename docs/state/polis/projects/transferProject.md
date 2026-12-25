<!-- dmg-core docs gen — не править -->

# Передать проект

Вид: UC (`useCase`) · id: `polis/projects/transferProject` · открыт человеку

Передаёт проект другому полису — компании, отделу или проекту-полису. Передаёт организатор обоих полисов. Руководитель проекта уже должен быть членом нового полиса, а нынешнее имя проекта — свободно там. Стадии, приёмки, сроки, руководитель, история и «Труд» остаются при проекте; права дальше считаются по новому полису. По прежнему адресу «компания/проект» его больше не найти, имя там свободно. Откуда, куда, причина, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/transfer-project.uc.ts`, `backend/projects/src/project/uc/transfer-project.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Руководитель проекта — член компании](project.md#managerIsMember), [Имя свободно в компании](project.md#nameFree)
- → Публикует: [Проект изменён](events.md#project/changed)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Вести проект может только член компании](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user
- `policy`: `canTransfer` — Организатор обоих полисов; отказ: «Это может только организатор обоих полисов.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `polisId` | string (uuid) | да | Идентификатор полиса, которому передают |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
