# Экраны задач в приложении

**Назначение:** как боту приложения на `dmg-ui` показать «На мне», «Я поручил» и уведомления о задачах готовыми экранами, принести карточку своего вида или собрать свои экраны из тех же частей. Операции под ними — [задачи и «Текущие»](./connect-tasks.md). Записать сделанное без поручения — [отдельный экран](./connect-done.md).

**Обязательных частей нет.** Готовые экраны — заготовка: подходит — [подключи](#подключить). Экраны свои — возьми [кирпичи](#свои-экраны-из-кирпичей), любые, модуль для этого не нужен.

---

## Подключить

Нужны [установка](./connect.md#установка), «Полис» и «Проекты» в `AppDef` и `dmg-ui` не ниже `0.66.0`. Назови своё приложение [хозяином](./connect-actions.md#приложение-хозяин) своих полисов: без этого поручений на экранах нет. Без этого входа `dmg-ui` пакету не нужна. Всё ниже — из `open-polis/tasks-ui`:

| Куда | Что |
|---|---|
| набор UI, `UiSetDef` | `TasksUiModuleDef` |
| `UiAppDef`, `stories` | `ViewMyTasksStoryDef`, `HandleTaskStoryDef`, `ViewAuthoredTasksStoryDef`, `GiveTaskStoryDef` |
| `UiAppDef`, `notifications` | `TaskOpenedNotificationDef`, `TaskSettledNotificationDef`, `TaskRefusedNotificationDef` |
| `UiAppDef`, `entries` | своя точка, например `tasks`, с адресом `MyTasksScreenDef.at({})` |
| `AppCodeLoaders` | `tasksCodes({ app: 'shop', logger })`: имя, которым приложение подписывается у polis, и его лог |
| `AppChatViews` | `tasksChatViews` |

Модуль зовётся `polisTasks`, это имя занято. Команду и пункт меню он не берёт. Проверяешь набор целиком, `AppCodeLoaders.ofSet` и `AppChatViews.ofSet`, — `tasksCodes` и `tasksChatViews` нужны и там.

**Уведомления** ждут событий: [подключи их чтение](./connect-app-tasks.md#события) и `UiNotifier` из `dmg-ui/server`. Беседам нужен `peers` — адрес человека по его id. Нет их — экраны работают, сообщений нет. Своих задач не открываешь — сверять нечего: `resync: async () => ok()`.

## Карточка вида

[Приложение открывает задачи](./connect-app-tasks.md) с `kind`, а карточку приносит вкладом с тем же ключом:

```ts
export const PackOrderPlugDef = PlugDef.define({
  name: 'packOrder',
  label: 'Собрать заказ',
  description: 'Заказ ждёт сборки.',
  socket: TaskKindSocketDef,
  key: 'orders.pack', // он же `kind` в openAppTask
  reads: [GetOrderUcDef],
  data: v.object({ orderId: F.uuid('заказа'), name: v.pipe(v.string(), v.description('Название')) }),
  texts: { title: 'Собери заказ «{name}»', facts: ['Склад: южный'] }, // «Склад:» будет жирным
  variants: {
    pack: {
      label: 'Собран',
      description: 'Всё в коробке.',
      effect: 'заказ «{name}» уйдёт курьеру',
      uc: PackOrderUcDef,
      confirm: { label: 'Заказ собран?', description: 'Курьера вызовем сразу, отменить нельзя.' },
      done: 'Готово, заказ «{name}» ждёт курьера.',
    },
  },
});
```

Её код — `PlugCode` из `dmg-ui`: `load` читает, есть ли что решать, `commands` собирает вход операции; подключают его, как у любого вклада, `CodeLoader.plug`.

- **На входе** — `key`, `refs`, `since` и `expiresAt`, если назван. `refs` — строки, которые положило само приложение: разбери их схемой.
- **Тексты:** `title` — обязателен, `lines` — сведения, `facts` — факты, `notice` — строка для «Новая задача: …», нет её — `title`.
- **Подпись в `lines` и `facts` — жирная:** всё до первого «: » в строке, если это не длиннее 30 знаков. Двоеточие без пробела не делит, «Встреча в 10:30» останется как есть.
- **`effect`** — что будет после нажатия, стоит строкой над кнопками.
- **`load` вернул `undefined` — решать нечего:** задача не показана, уведомления нет, и в журнале об этом не предупреждают. Так отвечай, когда дело решено или решает другой.
- **Кнопка со ссылкой, `to`,** ведёт только на первый экран истории своего модуля: иначе граф красный, UI-03.
- **«На мне» на стартовом экране, а карточка ведёт в твой раздел** — граф красный, UI-37: вход из меню правило не считает, и раздел выглядит вспомогательным. Запиши долг с узлом раздела и правилом `UI-37`.
- **Задачу закрывает операция приложения:** `closeAppTask`, [до своей записи](./connect-app-tasks.md#сначала-polis-потом-своё). Кнопка этого за неё не сделает.
- **`confirm` — постоянный текст, подстановок в нём нет:** `{name}` человек увидит буквально, и проверки промолчат. А вопрос в беседе встаёт на место карточки. Поэтому в `confirm.label` — вид дела, «Заказ собран?», а не «Уверен?»; в `description` — чего не вернуть. Какой именно — говорят `title` и `effect` до нажатия и `done` после: в них подстановки есть. Имя нужно в самом вопросе — кнопка с `to` на свой экран: его текст рисуешь ты.
- **Карточки нет или она упала** — человек видит `text` задачи без кнопок, остальные задачи целы. Почему упала — в логе приложения, источник `polisTasks`.

## Свои экраны из кирпичей

Кирпич — правило, в котором легко ошибиться. Сам он ничего не читает и не пишет: операции зовёшь ты, ему отдаёшь ответ. Готовые экраны стоят на них же. Вход тот же, `open-polis/tasks-ui`.

| Что нужно | Кирпич |
|---|---|
| только свои задачи, дольше ждущие первыми | `new OwnTasks(app, polises)`: `waiting(tasks)` — одной очередью, `apart(tasks)` — `ofApp` и `errands` порознь, `has(task)` — своя ли одна |
| задача по ссылке | `own.find(tasks, { taskId })` или `{ kind, key }`, тип — `TaskAddress`; `undefined` — больше не ждёт, и чужая тоже |
| слова о задаче | `new TaskWords({ timeZone, personId })`: `errand` — от кого, где, срок; `waits` — с какого дня ждёт; `facts` — всё о поручении, и что сделано; `brief` — для уведомления; `state`, `reason`, `done`, `outcome` — состояние, причина, «Сделано», чем кончилась; `person` — имя, себя — «ты» |
| строка «**Подпись:** значение» | `appendFacts(text, facts)` — в `TextBuilder`; `factLines(facts)` — простым текстом, для уведомления; `TaskFactVo`, `TaskFactsVo` — схемы для `data` экрана |
| что человек может сделать | `taskActions(task, personId)` по ответу `getTask`: `take`, `complete`, `decline`, `cancel` и `declineCloses` — отказ закроет задачу, предупреди; тому, кто закрыл, — `sayWords`, `reviseWords` (обе — `sayTaskWords`) и `eraseWords` (`eraseTaskWords`). `cancel` открыт и автору, который вышел из полиса: ему polis откажет |
| куда и кому поручить | `new TaskPlaces({ app, personId })`: `toRead` — какие полисы прочитать, `where` — куда можно, `people` — кому. Состоит ли человек в полисе и открыт ли тот, проверяет `where`, а не `people`: полис взят из адреса — откажет `createTask` |
| ждёт ли ещё, перед сообщением | `stillWaits(task, personId)` по свежему `getTask`. `true` и для вышедшего из полиса, и для чужого поручения: своя ли задача, спроси `OwnTasks` |
| слова отказов | `TaskRefusals.read` — у списка, `.open` — у чтения поручения, `.decide`, `.give`: код и текст, прямо в `caught` представления; действуют только на ошибки из `catches` экрана |

Свои дела и поручения двумя списками — `load` своего экрана:

```ts
const [tasks, polises] = await Promise.all([
  read(ListPersonTasksUcDef, { personId }),
  read(ListPolisesUcDef, {}),
]);
if (!tasks.ok) return tasks;
if (!polises.ok) return polises; // без хозяев список неполный: не показывай
const words = new TaskWords({ timeZone: context.timeZone, personId });
const { ofApp, errands } = new OwnTasks('shop', polises.value).apart(tasks.value);
return ok({
  ofApp: ofApp.map((task) => task.text),
  errands: errands.map((task) => ({
    taskId: task.taskId, text: task.text,
    facts: [...words.errand(task), words.waits(task)], // в data — TaskFactsVo
  })),
});
```

Поручение с решениями — экран читает `getTask` и `listPolises`, кнопки открывает по `can`:

```ts
const task = found.value;
if (!new OwnTasks('shop', polises.value).has(task)) return TaskErrors.NOT_FOUND.err(params);
return ok({ text: task.text, facts: words.facts(task), can: taskActions(task, personId) });

// в ErrandScreenDef — все отказы его операций, о которых говорит decide
catches: [
  CoreErrors.SERVICE_UNAVAILABLE, CoreErrors.ACCESS_DENIED, PolisErrors.OWNER_APP_OTHER,
  TaskErrors.NOT_FOUND, TaskErrors.CLOSED, TaskErrors.TAKEN, TaskErrors.ALREADY_DECLINED,
],

ScreenPresenter.of(ErrandScreenDef, {
  caught: TaskRefusals.decide, // «Задачу уже закрыли.», «Такой задачи нет.»
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(ErrandScreenDef.label);
    const said = appendFacts(new TextBuilder().bold(data.text).paragraph(), data.facts);
    if (data.can.declineCloses) said.paragraph().text('Откажешься — задача закроется.');
    return kit.message(said.build(), kit.options);
  },
});
```

Поставить: где и кому.

```ts
const places = new TaskPlaces({ app: 'shop', personId });
// каждый из places.toRead(listPolises) прочитай: getPolis с nested: true
const where = places.where(polises); // polisId и name
// у выбранного — getPolis и getParticipants
const people = places.people(polis, participants); // undefined — хозяин полиса не ты
```

- **Имена и типы — договор,** перемена будет в `CHANGELOG.md`. Тексты — нет: их polis может поправить, в своих проверках на них не опирайся.
- **Слова отказов действуют только на ошибки из `catches` экрана:** у остальных человек увидит текст самой ошибки. Граф и `tsc` об этом не скажут — сверь `catches` с отказами операций экрана. `CoreErrors.SERVICE_REFUSED`, отказ, которого приложение не знает, есть в `read` и `open`: добавляй его на экран, который только читает. Экрану с действиями — нет: после «Выполнено» человек прочёл бы «Задача сейчас не открывается», а форма с написанным закрылась бы. Там в `load` замени его своей ошибкой с нужным `label` и в `catches` её не клади. Берёшь кнопки [отчёта](./connect-tasks.md#что-сделано) — добавь `TaskErrors.NOT_DONE` и `TaskErrors.NOTHING_CHANGED`; стёрт ли он, скажет `closed.wordsErasedAt`. Есть форма, и повтор операции безвреден — пиши `{ error: CoreErrors.SERVICE_UNAVAILABLE, form: true }`: при обрыве введённое не пропадёт.
- **Нужны свои слова отказа** — дополни: `caught: { ...TaskRefusals.give, [TaskErrors.ID_TAKEN.code]: '…' }`.
- **Кнопок организатора `taskActions` не даёт:** закрыть, отменить и передать чужое он вправе, [кто что может](./connect-actions.md#кто-что-может).

## Чего ждать

- **Показаны только свои задачи:** те, что открыло твоё приложение, — в любом полисе, а поручения людей — из полисов, где `ownerApp` — это ты. Чужое поручение человек увидит в приложении-хозяине. Так на всех экранах: «На мне», «Я поручил», поручение по ссылке, выбор места для нового. У задачи внутри [вложенной цели](./connect-projects.md#цели-внутри-цели) «Где» называет только её, без внешней.
- **Рисуешь экран своим видом — скажи сам то, что говорит наш.** «На мне», `card.offered`: поручение предложено списку, никто ещё не взял. Поля нет — делает он сам или это задача твоего приложения: такую не берут, её решают кнопки карточки. «Поручение», `erased`: отчёт стёрт, нового нет. `closer` — смотрит тот, кто закрыл её выполненной, `said` — отчёт есть: из них выведены кнопки отчёта; сам текст — в `facts`, «Сделано». **У «На мне» и «Я поручил» свой вид — клади в `caught` и `CoreErrors.SERVICE_REFUSED`:** возьми `TaskRefusals.read` целиком или допиши код к своим словам. Без него на незнакомый отказ чтения человек видит «Сейчас это сделать нельзя», а `tsc` и тесты об этом молчат.
- **Полис без хозяина не показывает никто,** и [событий](./connect-app-tasks.md#события) о нём нет. Вложенный хозяина не наследует: назови его у каждого, где ставят поручения. Поручения из него отдают только операции: `listPersonTasks` и `listAuthoredTasks` отвечают обо всём. Хозяина называет владелец сервиса, команда `polis.setOwnerApp`; прежние поручения после этого появятся.
- **polis не отвечает** — «Ответ не пришёл. Попробуй ещё раз.» Оборвалось на отправке причины, отчёта или новой задачи — написанное цело, «Отправить» повторяет его и второго действия не заведёт; на «Беру» и «Стереть отчёт» — карточка и «Прошло ли действие, неизвестно…» Твоя команда, которая пишет в polis, в это время [отказывает](./connect-app-tasks.md#сначала-polis-потом-своё); то, чему polis не нужен, работает. Ответил отказом, которого твой тег не знает, — список и поручение «сейчас не открывается. Попробуй позже.», а на действие — «Сейчас это сделать нельзя»; написанное цело, «Отправить» шлёт его снова.
- **Закрывая поручение, человек может написать отчёт,** до 1000 знаков: его видят все, кому видно поручение, и автор — в уведомлении. Исправить и стереть может только закрывший. Стёртое остаётся в сообщениях, которые бот уже отправил, и в собранном [итоге дня](./connect-day-summary.md).
- **Показаны первые 20 задач,** остальные появятся, когда человек разберёт эти: каждая карточка — твоё чтение.
- **Адрес на задачу:** `MyTasksScreenDef.at({ task: taskId })` или `at({ kind, key })`. Её уже нет или она чужая — сказано, что она больше не ждёт, с кнопкой ко всем: другую вместо неё не показываем, человек решил бы не ту. Решил по ссылке — дальше общий список. На поручение — `TaskScreenDef.at({ taskId })`: на чужое ответ тот же, что на несуществующее, — «Такой задачи нет.»
- **Проверяешь экраны на своих ответах** — ответь и на `listPolises`: по нему они узнают хозяина.
- **Повтор события** отсеивает `UiNotifier`, пока жив снимок беседы: `MemoryConversationStore` забывает его с перезапуском.
