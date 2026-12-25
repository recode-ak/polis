<!-- dmg-core docs gen — не править -->

# Сменить руководителя

Вид: UC (`useCase`) · id: `polis/polis/changeLeader` · открыт человеку

Ставит руководителем компании другого организатора с голосом; может любой организатор, и сам руководитель, согласие прежнего не нужно. Действует сразу, прежний остаётся организатором. Причина обязательна: пояснение в несколько строк, документы — ссылками в нём; верна ли она, система не проверяет. Оба человека, причина, день и автор видны всем и остаются в истории.

Код: `platform/domain/src/polis/polis/uc/change-leader.uc.ts`, `backend/polis/src/polis/uc/change-leader.uc.ts`

## Связи

- → Публикует: [Сменён руководитель](events.md#polis/leaderChanged)
- → Отказывает ошибкой: [Руководителю нужен голос](errors.md#polis/POLIS_LEADER_NEEDS_VOICE), [Уже руководитель](errors.md#polis/POLIS_LEADER_SAME), [Полиса нет](errors.md#polis/POLIS_NOT_FOUND), [Не организатор](errors.md#polis/POLIS_ORGANIZER_ABSENT)
- → Работает с агрегатом: [Полис](polis.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор компании; отказ: «Это может только организатор этой компании.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор сущности |
| `personId` | string (uuid) | да | Идентификатор человека, о котором запись |
| `basis` | string | да | Причина смены руководителя |

Незнакомые поля — отказ.

### `output`

_Полей нет._
