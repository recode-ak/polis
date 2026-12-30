<!-- dmg-core docs gen — не править -->

# «Текущие» полиса

Вид: UC (`useCase`) · id: `polis/projects/getCurrent` · открыт человеку

Чем полис занят сейчас: открытые цели и задачи в его «Текущих» — двумя списками, в каждом давние первыми, по дню заведения, а задача приложения — по дню, с которого ждёт, app.since: перемещение порядка не меняет. Цель — такая же, как в listProjects, задача — как в listTasks. Цель внутри другой в «Текущих» не стоит: её дают goals внешней и listNestedGoals. Задачи, лежащие в целях, сюда не входят, и у цели из «Текущих»: их даёт listTasks с goalId. Закрытое — в listProjects и listTasks; у закрытого полиса оба списка пусты.

Код: `platform/domain/src/projects/project/uc/get-current.uc.ts`, `backend/projects/src/project/uc/get-current.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md), [Люди по списку uuid](../user/getUsersByIds.md) (внешний модуль)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `polisId` | string (uuid) | да | Идентификатор компании |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `goals` | object[] (поля — в Def, отпечаток 4715) | да | Открытые цели в «Текущих», давние первыми |  |
| `tasks` | object[] (поля — в Def, отпечаток dae5) | да | Открытые задачи вне целей, давние первыми | внутри: чувствительное |
