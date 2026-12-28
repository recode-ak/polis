<!-- dmg-core docs gen — не править -->

# Перенести прошлую цель

Вид: UC (`useCase`) · id: `polis/projects/importGoal` · открыт человеку

Временная, для переноса прошлого, будет удалена. Приложение, которое ведёт полис, заводит в его «Делах» прошлую цель одного человека вместе с её уроками: уроки — закрытые задачи приложения вида kind, исполнитель у всех один, personId. У цели, её закрытия, начала и конца каждого урока — свой день, happened, с пометкой imported; at и since — день записи. Названо closed — цель закрыта, и её примет и закрытый полис, а ведущий может уже не быть его членом; не названо — остаётся открытой, полис открыт, ведущий — его член. Любой день — не позже сегодняшнего, по UTC, иначе PROJECT_DAY_AHEAD и не записано ничего; порядок дней не сверяется. Цель с этим id в этом полисе уже есть — imported: false, ничего не записано и не сверено: повторять безопасно, исправить повтором нельзя. SERVER_INTERNAL — повтори тем же составом и в тот же полис: уроки вторыми не лягут; то же и на повтор — цель или уроки остались без истории, повторами не исправить. Событий приложениям нет.

Код: `platform/domain/src/projects/project/uc/import-goal.uc.ts`, `backend/projects/src/project/uc/import-goal.uc.ts`

## Связи

- → Вызывает UC: [Полис](../polis/getPolis.md)
- → Проверяет правило: [Открытая цель — в открытый полис](../polis/polis.md#placeOpen), [Все дни уже наступили](project.md#daysPast), [Id свободен](project.md#idFree), [Руководитель проекта — член полиса](project.md#managerIsMember), [Имя свободно в полисе](project.md#nameFree)
- → Публикует: [Проект выполнен](events.md#project/completed), [Проект заведён](events.md#project/created), [Проект остановлен или отменён](events.md#project/stopped), [Приложение закрыло задачу](events.md#task/appClosed), [Приложение открыло задачу](events.md#task/appOpened)
- → Отказывает ошибкой: [Полис закрыт](../polis/errors.md#polis/POLIS_CLOSED), [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [День ещё не наступил](errors.md#project/PROJECT_DAY_AHEAD), [Id занят](errors.md#project/PROJECT_ID_TAKEN), [Вести проект может только член полиса](errors.md#project/PROJECT_MANAGER_NOT_MEMBER), [Имя занято](errors.md#project/PROJECT_NAME_TAKEN)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Id цели от приложения: по нему узнаётся повтор |
| `polisId` | string (uuid) | да | Идентификатор компании |
| `name` | string | да | Имя проекта |
| `result` | string | да | Результат проекта |
| `managerId` | string (uuid) | да | Идентификатор того, кто вёл цель |
| `personId` | string (uuid) | да | Идентификатор исполнителя |
| `day` | string (date) | да | начала цели |
| `kind` | string | да | Вид задачи; какие бывают, решает приложение |
| `lessons` | object[] (поля — в Def, отпечаток e68f) | да | Прошлые уроки, все закрытые |
| `closed` | object \| object (поля — в Def, отпечаток 53d1) | нет | Чем и когда кончилась; нет — цель остаётся открытой |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `imported` | boolean | да | true — записано сейчас; false — цель уже была |
