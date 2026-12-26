<!-- dmg-core docs gen — не править -->

# Перенести срок стадии

Вид: UC (`useCase`) · id: `polis/projects/moveStageDue` · открыт человеку

Называет срок стадии, переносит или снимает его, пока она не сдана; прошедший день назвать можно. Переносишь или снимаешь срок — назови причину; назвать впервые можно и без неё, но не назвал — позже не добавить. Впервые названный срок — не перенос; снять и назвать снова — два переноса. Первый срок остаётся виден рядом с нынешним, число переносов — в проекте. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.

Код: `platform/domain/src/projects/project/uc/move-stage-due.uc.ts`, `backend/projects/src/project/uc/move-stage-due.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner)
- → Публикует: [Срок стадии изменён](events.md#project/stageDueMoved)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND), [Нужна причина](errors.md#project/PROJECT_REASON_REQUIRED), [Стадии нет](errors.md#project/PROJECT_STAGE_NOT_FOUND), [Стадия не в том состоянии](errors.md#project/PROJECT_STAGE_WRONG_STATE)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canManage` — Организатор управляющего полиса или руководитель проекта: `canOrganize` — Организатор управляющего полиса или `isManager` — Руководитель проекта, пока он член компании; отказ: «Это может только организатор полиса, который управляет делом, или руководитель проекта. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `stage` | integer | да | Номер стадии в проекте |
| `due` | string (date) \| null | да | Новый срок, день в виде ГГГГ-ММ-ДД; null — снять срок |
| `reason` | string | нет | Причина; нужна, чтобы перенести или снять срок; нет — не назвали, позже не добавить |

Незнакомые поля — отказ.

### `output`

_Полей нет._
