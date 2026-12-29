# Повторить действие: что значит «уже так»

**Назначение:** ответ на действие потерялся — как узнать, записалось ли оно, и какой отказ на повтор значит, что всё уже сделано. Сами действия и кто их может — [менять из приложения](./connect-actions.md).

---

## Исход неизвестен

Действие ответило `SERVICE_UNAVAILABLE` — записалось оно или нет, неизвестно: приложение ждёт 5 секунд, а действие стоит в очереди до 10.

1. Подожди 10 секунд, даже если чтения уже отвечают: действие ещё может исполниться.
2. Повтори то же самое, с теми же id. Второй записи не будет: сделанное ответит «уже так» — по [таблице](#таблица).
3. Прошло больше, и за это время могли действовать другие, — сначала перечитай: старый повтор [может изменить новое](#повтор-опоздал).

- **10 секунд — предел очереди, а не исполнения.** Обычно к этому сроку всё кончено, но обещания нет. Очередь живёт в памяти: сервис перезапустился — старый запрос уже не исполнится.
- **Со своим id повторяй спокойно:** какая из двух попыток пройдёт первой, неважно. **Без id не шли нового значения, пока не ответили на повтор прежнего:** опоздавшее старое легло бы поверх.
- **По одному чтению не решай, что действие не записалось:** чтение очереди не ждёт.

Исключение — `acceptMember` и `addParticipant` с `service: 'user'` в отказе: не ответил сервис людей, ничего не записано.

**Id придумай и сохрани до первого вызова:** `polisId` у `foundPolis`, `projectId` у `createProject` и `addGoal`, `taskId` у `createTask`, `periodId` у участников, `reportId` у отчётов. Без своего id повтор заведения ответит «имя занято», и чьё оно, не понять, а запоздавший уход закроет новый период того, кто вернулся.

## Таблица

«Никто» — действие можно послать и [без человека](./connect-actions.md#без-человека), от самого приложения-хозяина.

| Операция | От кого | «Уже так» |
|---|---|---|
| `foundPolis` | организатор родителя | `POLIS_ID_TAKEN` |
| `renamePolis`, `describePolis`, `setVoicePath` | организатор | `POLIS_NAME_SAME`, `POLIS_DESCRIPTION_SAME`, `POLIS_VOICE_PATH_SAME` |
| `acceptMember` | организатор | `POLIS_ALREADY_MEMBER` |
| `excludeMember` | организатор | `POLIS_NOT_MEMBER`; исключил сам себя — `ACCESS_DENIED`, проверь `members` в `getPolis` |
| `grantVoice`, `revokeVoice` | организатор | `POLIS_VOICE_ALREADY`, `POLIS_VOICE_ABSENT` |
| `addOrganizer`, `removeOrganizer` | организатор | `POLIS_ORGANIZER_ALREADY`, `POLIS_ORGANIZER_ABSENT`; снял сам себя — `ACCESS_DENIED`, проверь `organizerSince` в `members` |
| `changeLeader` | организатор | `POLIS_LEADER_SAME` |
| `enterPolis` | организатор родителя | `POLIS_ORGANIZER_ALREADY` |
| `openEnrollment`, `closeEnrollment` | организатор | `POLIS_ENROLLMENT_OPEN`, `POLIS_ENROLLMENT_CLOSED` |
| `joinPolis` | кто вступает | с `periodId` — `POLIS_PERIOD_ID_TAKEN`; без него — `POLIS_ALREADY_PARTICIPANT` |
| `addParticipant` | организатор или никто | то же |
| `leaveParticipation` | кто уходит | с `periodId` — `POLIS_PERIOD_ENDED`; без него — `POLIS_NOT_PARTICIPANT` |
| `endParticipation` | организатор или никто | то же |
| `setOutcome` | организатор или никто | `POLIS_OUTCOME_SAME` |
| `leavePolis` | кто выходит | `ACCESS_DENIED` — как и всякому, кто не член: проверь `members` в `getPolis` |
| `correctBasis`, `correctWords` | автор записи | `POLIS_BASIS_SAME`, `PROJECT_NOTHING_CHANGED` |
| `createProject` | организатор полиса, где дело встанет, или никто: цель | `PROJECT_ID_TAKEN` |
| `addGoal` | организатор, руководитель внешней или никто | `PROJECT_ID_TAKEN`, даже если внешнюю уже сдали или закрыли |
| `startGoal`, `submitGoal` | организатор или руководитель вложенной; `startGoal` — или никто | `PROJECT_GOAL_WRONG_STATE` со `step` — `started`, `submitted` |
| `acceptGoal` | кто в `acceptors` | `PROJECT_CLOSED` со `state: 'completed'` |
| `giveOwnPolis` | организатор полиса, где стоит цель | `PROJECT_HAS_OWN_POLIS`, если `ownPolisId` в отказе — твой |
| `changePolisKind` | организатор полиса и родителя | `POLIS_KIND_SAME`; `projectId` нового дела — в `listProjects` |
| `assignManager`, `assignAcceptor` | организатор | `PROJECT_NOTHING_CHANGED` |
| `changeProject`, `changeStage`, `moveStageDue` | организатор или руководитель дела | `PROJECT_NOTHING_CHANGED` |
| `startStage`, `submitStage` | организатор или руководитель дела | `PROJECT_STAGE_WRONG_STATE` со `state` — `started`, `submitted` |
| `removeStage`, `splitStage` | организатор или руководитель дела | `PROJECT_STAGE_NOT_FOUND`: прежнего номера в плане больше нет |
| `acceptStage` | принимающий или организатор | `PROJECT_STAGE_WRONG_STATE` со `state: 'accepted'` |
| `completeProject` | принимающий, организатор или никто: цель | `PROJECT_CLOSED` со `state: 'completed'` |
| `cancelProject` | организатор | `PROJECT_CLOSED` со `state: 'stopped'` и `cancelled: true` |
| `stopProject` | организатор или никто: цель | `PROJECT_CLOSED` со `state: 'stopped'` без `cancelled` и `became` |
| `moveProject` | организатор | `PROJECT_NOTHING_CHANGED` |
| `createTask` | член полиса | `TASK_ID_TAKEN` |
| `takeTask` | названный в списке | `TASK_TAKEN`, если `assigneeId` в отказе — твой |
| `completeTask` | исполнитель или организатор | `TASK_CLOSED` со `state: 'done'`; дошли ли `words` — в `closed.words` |
| [`sayTaskWords`](./connect-tasks.md#что-сделано) | кто закрыл задачу | `TASK_NOTHING_CHANGED` |
| `eraseTaskWords` | кто закрыл задачу | не отказ: слова уже стёрты |
| `declineTask` | исполнитель или названный в списке | `TASK_ALREADY_DECLINED` или `TASK_CLOSED` со `state: 'declined'` |
| `cancelTask` | автор или организатор | `TASK_CLOSED` со `state: 'cancelled'` |
| `assignTask`, `changeTask`, `moveTask` | автор или организатор | `TASK_NOTHING_CHANGED`; у `assignTask` — пока [никто из списка не отказался](#повтор-опоздал) |
| `turnIntoGoal` | организатор | `TASK_CLOSED` с `projectId` новой цели; `getProject` по нему ответил `PROJECT_NOT_FOUND` — [повтори ещё раз](./connect-tasks.md#сделать-целью) |
| [`openAppTask`](./connect-app-tasks.md) | никто | не отказ: тот же `taskId`, `openedFor` пуст |
| `closeAppTask` | никто | не отказ: `closed: false` |
| `syncAppTasks` | никто | не отказ: `opened: 0`, `closed: 0` |
| [`recordAppReport`](./connect-reports.md) | никто | не отказ: `recorded: false` |
| `writeReport` | кто пишет | не отказ: `recorded: false` |
| `reviseReport` | кто записал | `REPORT_NOTHING_CHANGED` |
| `eraseReport` | кто записал | не отказ: слова уже стёрты |
| [`setSummaryTime`](./connect-day-summary.md#час) | организатор компании | `COMPANY_DAY_TIME_SAME` |
| `setReportingMark` | организатор или никто | не отказ: метка та же |

**Вслепую не повторяй** `addStage` и `returnStage`: сначала `getProject`. Повтор `addStage` заведёт вторую стадию, а повтор `returnStage` вернёт и новую сдачу.

## Как читать отказ на повтор

- **«Уже так» — о том, что сделано, а не о твоих словах.** Причину, день и остальные поля polis не сравнивает: то же мог сделать другой человек и по другой причине. Чьё записано — в истории.
- **Любой другой отказ значит, что не записал ничего этот вызов,** а не первый. Между ними у человека могли забрать права — `ACCESS_DENIED`, полису назвать хозяина — `POLIS_OWNER_APP_OTHER`, дело закрыть. Прошла ли первая попытка, скажет чтение.
- **`refused` у `syncAppTasks` — не отказ сверки:** не записаны только названные строки, остальные прошли. Повтор вернёт их же, пока причина не ушла.
- **Свой id узнаётся раньше остального:** `POLIS_ID_TAKEN`, `PROJECT_ID_TAKEN`, `TASK_ID_TAKEN`, `POLIS_PERIOD_ID_TAKEN` и `POLIS_PERIOD_ENDED` приходят и тогда, когда имя занято, набор или сам полис закрыт. Раньше них — только право, хозяин и «человека не знает сервис людей».
- **Похожее, но не «уже так»:**
  - `POLIS_ENROLLMENT_CLOSED` у `joinPolis` — вступить не вышло;
  - `POLIS_ALREADY_PARTICIPANT` при своём `periodId` — открыт другой период, например прежний уход не дошёл: сначала закончи его;
  - `POLIS_NOT_PARTICIPANT` у `setOutcome` — человек участником не был, итог не записан;
  - `POLIS_PERIOD_NOT_FOUND` — у этого человека такого периода нет: проверь id;
  - `PROJECT_CLOSED` с другим `state`, `cancelled` или с `became` — закрыли иначе;
  - `REPORT_ID_TAKEN` — под этим `reportId` записано другое, а то же самое ответило бы `recorded: false`; `REPORT_ERASED` — был записан и стёрт;
  - `TASK_CLOSED` с другим `state` — тоже; `TASK_TAKEN` с чужим `assigneeId` — взял другой.

## Повтор опоздал

Повтор пришёл через час или день, а с тех пор что-то изменили:

- **Полис закрыт.** Заведение, приход и уход со своим id ответят «уже так», как в таблице. Приём, голос, организаторы, руководитель и набор — `POLIS_CLOSED`: прошла ли первая попытка, видно в `getPolis`.
- **Итог сменили** — старый `setOutcome` вернёт прежний текст, и в закрытом полисе тоже. Так же прежнее вернут `renamePolis`, `changeLeader`, `changeProject` и любая другая правка, которую с тех пор отменили: их опоздавший повтор — новое действие. Сначала перечитай.
- **Задачу или цель с тех пор переместили, поправили или отдали другим** — опоздавшие `assignTask`, `changeTask`, `moveTask` и `moveProject` вернут прежнее, а `assignTask` ещё и снимет того, кто взял. Сначала `getTask` или `getProject`.
- **Слова о сделанном с тех пор исправили или стёрли** — опоздавший `sayTaskWords` вернёт прежние, и стёртые тоже, а опоздавший `eraseTaskWords` сотрёт сказанные заново. Сначала `getTask`.
- **Отчёт с тех пор исправили** — опоздавший `reviseReport` вернёт прежние слова. Сначала `listReports`.
- **Задачу приложения с тех пор закрыли** — опоздавший `openAppTask` откроет новую, с тем же ключом. Повторяй не его, а [свою команду](./connect-app-tasks.md#сначала-polis-потом-своё): она сперва посмотрит, ждёт ли ещё дело.
- **Кто-то из списка успел отказаться** — повтор `assignTask` с тем же списком не «уже так», а новое действие: отказ забыт, человека зовут снова, а взявший снят. Сначала `getTask`.
- **Закрытие оборвалось** — полис может быть закрыт, а дело ещё открыто: закрой его тем же действием и с тем же `happened`, [оно дойдёт до конца](./connect-projects.md#закрыть-проект).
- **Смена вида оборвалась** — вид может быть новый, а дело ещё открыто или не заведено: повтори то же, [оно закроется или появится](./connect-projects.md#полис-меняет-вид). `turnIntoGoal` — так же: задача закрыта, цели нет, [повтори](./connect-tasks.md#сделать-целью).
- **Вид с тех пор сменили обратно** — опоздавший `changePolisKind` сменит его снова и закроет или заведёт дело. Сначала `getPolis`: какой вид сейчас.
