# Сверка задач приложения

**Назначение:** как держать [задачи от имени приложения](./connect-app-tasks.md) верными: задание сверки целиком, правила списка, первая сверка вида, предел и сбои.

---

## Сверка обязательна

Команда [сначала пишет в polis, потом у себя](./connect-app-tasks.md#сначала-polis-потом-своё). Сверка, `syncAppTasks`, — страховка: своя запись упала, ответ или событие потерялись, дело сменилось в самом polis. Называешь всё, что ждёт сейчас, по одному виду — недостающее откроется, изменившееся поправится, лишнее закроется, `cancelled`. Делает это задание, и зовут его **при запуске, по расписанию и в `resync`** [подключения к событиям](./connect-app-tasks.md#события).

- **Команде она не замена:** молчал polis — команда отказала, и дописывать нечего. Не пиши у себя в расчёте на то, что сверка дошлёт.
- **Одна очередь с командами:** список верен на миг, когда собран, — открытое позже она закроет, закрытое откроет заново. Поэтому и сбор списка, и вызовы идут под тем же замком, `appTasks`, что у команд.

## Задание

Магазин зовёт сборщиков собрать заказ. `shop` здесь вымышлен: polis знает только [имена из `listApps`](./connect-app-tasks.md#порядок-подъёма). Как устроено задание — `docs/guides/job.md` пакета `dmg-core`.

```ts
// домен: orders/order/job/sync-pack-tasks.job.ts; у модуля — dependsOn: [ProjectsModuleDef]
export const SyncPackTasksJobDef = JobDef.define({
  name: 'syncPackTasks',
  label: 'Сверить задачи сборщиков',
  description: 'Приводит задачи «Собери заказ» в polis к заказам, которые ждут сборки.',
  schedule: { kind: 'interval', intervalMs: 3_600_000, runAtStart: true },
  scans: [OrderArDef],
  calls: [ListAppTasksUcDef, CloseAppTaskUcDef, SyncAppTasksUcDef],
});

// бэкенд: orders/order/job/sync-pack-tasks.job.ts
const APP = 'shop';
const KIND = 'orders.pack';

export class SyncPackTasksJob extends JobFromDef<typeof SyncPackTasksJobDef, OrdersDeps> {
  constructor(deps: OrdersDeps, module: typeof OrdersModuleDef) {
    super(SyncPackTasksJobDef, deps, module);
  }

  protected run(job: JobRun): Promise<JobReport> {
    // Один вид — один шаг: вернул отказ или бросил — `failed: 1`, и `resync` повторит.
    // Замок — тот же, что у команд: от сбора списка до ответа polis.
    return job.forEach([KIND], () => this.resolve.appTasks.run(() => this.sync(job.trace)));
  }

  private async sync(trace: Trace) {
    const orders = await this.resolve.orders.findAwaitingPack(); // по всем полисам сразу
    const items = orders.map((order) => ({
      key: order.uuid,
      text: `Собери заказ «${order.name}»`,
      refs: { orderId: order.uuid },
      personIds: order.packers,
      polisId: order.polisId,
      since: order.paidAt,
    }));
    const past = await this.closePast(new Map(items.map(({ key, since }) => [key, since])), trace);
    if (!past.ok) return past;
    const quiet = this.resolve.quietSync ? { quiet: true as const } : {};
    const synced = await this.call(SyncAppTasksUcDef, { kind: KIND, items, ...quiet }, this.caller, trace);
    if (!synced.ok) return synced;
    const { opened, closed, refused } = synced.value;
    const { logger } = this.resolve.app;
    logger.info('orders', `Сверка задач: открыто ${opened}, закрыто ${closed}`);
    for (const { key, code } of refused) logger.warn('orders', `Задачу ${key} polis не взял: ${code}`);
    return ok();
  }

  /** Ключ прежний, а дело новое: `since` другой. Прошлую задачу закрываем, новую откроет сверка. */
  private async closePast(waits: ReadonlyMap<string, number | undefined>, trace: Trace) {
    const open = await this.call(ListAppTasksUcDef, { app: APP, kind: KIND }, this.caller, trace);
    if (!open.ok) return open;
    for (const { app } of open.value) {
      if (!app) continue;
      const since = waits.get(app.key);
      if (since === undefined || since === app.since) continue; // дела нет в списке, `since` не назван или прежний
      const past = { kind: KIND, key: app.key, outcome: 'done' } as const;
      const closed = await this.call(CloseAppTaskUcDef, past, this.caller, trace);
      if (!closed.ok) return closed;
    }
    return ok();
  }
}
```

- **Запускают его планировщик и `resync`.** При запуске главный — `resync`: он сверит сразу, как подключился к событиям. Расписание запустит сверку через три минуты после старта, если истории прогонов нет или срок уже прошёл; иначе — в свой срок.
- **`refused` сбоем задания не считай,** только пиши в лог. Полис ведёт другой, закрыт, цели нет — повтор ответит то же, а `resync` с `failed` повторял бы его через минуту и реже, до часа. Чинят настройку, дальше подберёт расписание. Отказ всей сверке — сбой: верни его из шага.
- **Исход называет команда,** когда закрывает. Лишнее сверка закроет как `cancelled`. Дело решают в самом polis и команды нет, а нужен `done` — закрой его в `closePast`: задача открыта, а дела в списке нет, потому что оно сделано.

## Список

- **Все полисы сразу.** Сверка по одному закроет задачи этого вида во всех остальных. По той же причине список нельзя делить на части, а пустой закроет всё.
- **Не прочитал часть своих данных — не сверяй вовсе:** неполный список закроет нужное. Верни отказ или брось.
- **Негодная строка — отказ всему списку,** `INPUT_VALIDATION`, и ничего не записано: `issues[].path` назовёт её номер. `kind`, `key` и `text` — от 1 до 500 знаков, `personIds` — хотя бы один человек, `polisId` и люди — uuid, ключи разные. Длинное имя обрежь сам, дело без людей в список не бери.
- **`refused` — отказ одной строке:** `ACCESS_DENIED` — полис ведёт не твоё приложение, `POLIS_NOT_FOUND`, `POLIS_CLOSED`, отказы цели. Остальные прошли, а прежняя задача с этим ключом осталась как была.
- **За раз — до 1000 строк:** это доли секунды, а клиент ждёт 5 с. Не дождался — `SERVICE_UNAVAILABLE`, а сервис доведёт сам: подожди и сверь снова.

## Ключ повторился, пока приложение лежало

Заказ собрали, вернули и оплатили снова, а приложение не работало. Сверка увидит тот же ключ и сочтёт, что ждёт прежнее: ни закрытия, ни новой задачи, ни события. Отличает их только `since`, и сравнивает его `closePast` в примере.

- **`since` — миг, с которого дело ждёт, и пока оно ждёт, он не меняется.** Годится миг оплаты; не годятся часы и `updatedAt`: каждая сверка закрывала бы задачу и открывала новую, с новым сообщением человеку.
- **Не назвал `since` — повтора не заметишь;** пример такую строку пропускает.
- **Стал брать `since` из другого поля** — переоткроются все, где он вышел иным: первую сверку после этого сделай тихой.

## Первая сверка вида

Люди уже знают о том, что ждёт, — перенеси тихо: `quiet: true` не шлёт событий `opened`, и потом этим же людям о тех же задачах они не придут. `settled` о закрытии придёт всегда. Старт и `resync` зовут сверку сами, поэтому тихую делают **до первого запуска бота с этим видом** — разовой командой, той же сборкой, но с `quietSync`:

```ts
// раннер: first-sync.ts; api — сборка бота с quietSync: true, без планировщика и FeedReader
const res = await api.runJob(OrdersModuleDef, SyncPackTasksJobDef, Trace.forJob(SyncPackTasksJobDef));
process.exit(res.ok && res.value.failed === 0 ? 0 : 1);
```

1. Останови бота, запусти команду: код 0 и ни одного `не взял` в логе. Иначе чини и повтори: бот открыл бы недостающее уже с сообщениями.
2. Запусти её ещё раз — в логе «открыто 0, закрыто 0». Не нули — список собирается не одинаково.
3. Запусти бота, без `quietSync`: иначе он не сообщит ни об одной новой задаче.

## Сбой

- **Успех — записаны задачи и история.** События могли не уйти: повтор их не пришлёт, след — только в логе сервиса.
- **`SERVER_INTERNAL`** — не записано ничего или задачи записаны, а история и события — нет. Повтори с новым списком: недостающее откроется, вторых задач не будет, но события о записанном не придут.
- **Событие — не единственный след:** человек видит задачу в списке и без сообщения.
