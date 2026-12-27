# Фаза 5 — гайды для приложений и пробы перед выпуском

**Назначение:** приложение ставит задачи и показывает «Текущие» по гайду; прежние клиенты, данные, снимок и возврат проверены запуском. Критерий К10 [описания](../spec.md) и сквозная сверка К1–К9.

**Режим:** документы и пробы. Код не меняется; нашлась ошибка кода — стоп, координатору.

## Границы

- **Входит:** гайды, `docs/index.md`, строка в `files` `package.json`, `CHANGELOG.md`, пробы на временных данных, команды для копии живых.
- **Не входит:** выпуск, тег, выкатка, правка чужих репо, `work/index.md` и `spec.md` — за координатором.
- **Нельзя:** сервер, ssh, живые данные, `data/`, push, `node_modules`, новые зависимости.

## Что уже есть

- Правила и коды — [модуль](../../../../platform/domain/docs/projects.md#задача), И36, И37, И21 в `docs/invariants/README.md`; слова ответов — «Готовится» в `CHANGELOG.md`.
- Стенды: `connect/src/live-service.fixture.ts`, `consumer.fixture.ts` (`ask`, `pass`, `alone`); образцы — там же, `actions.test.ts`, `repeat.test.ts`.
- Прошлая проба: `git show 67f9dc6:work/works/2026-12-27-polis-kinds/briefs/4-contract-probe.md`.
- **В тегах нет сервиса и стендов.** Исходники: `v0.11.0` — `3d0fc90`, `v0.10.0` — `7670fa4`. Версия — `git archive <хеш> | tar x` в свой временный каталог и `bun install --frozen-lockfile`.

## Гайды

Новый лист `docs/guides/connect-tasks.md` добавь в `files` `package.json` рядом с прочими `connect-*` и в `docs/index.md` после строки 52. В нём:

1. **Поставить:** `taskId` придумать и сохранить до вызова; `polisId`, `goalId?`, `text`, `due?` и ровно одно: `assigneeId` или `personIds`. Задача проекта со своим полисом — в «Текущих» этого полиса, `polisId` = `ownPolisId`.
2. **«Текущие»:** `getCurrent` — `goals` и `tasks`, только открытое; задач внутри целей нет, они в `listTasks` с `goalId`; закрытое — в `listTasks` и `listProjects`.
3. **Мои:** `listPersonTasks`. `active` — своя: «выполнено», «отказаться»; `waiting` — ждёт взятия: «взять», «отказаться». В `getTask` и `listTasks` у ждущей нет `assignee`, а взять могут те из `people`, у кого нет `declinedAt` и `left`. `vacant` — делать некому, нужен `assignTask`.
4. **Кто что может** — ссылкой на `connect-actions.md`, повторы — на `connect-repeat.md`.
5. **Сделать целью** и обрыв посередине; **переместить** задачу и цель.
6. **Порядок для приложений:** сервис → тег у всех → первая задача и первая цель в «Текущих».
7. **Чего нет:** задач с `happened`, исправления причины, уведомлений.

Прочие места; номера строк — на `9f2302b`:

| Где | Что должно стать |
|---|---|
| `connect.md:3, 5, 7` | приложение читает и меняет ещё и задачи; цель бывает в «Текущих», `current` |
| `:20–21, 25` | добавить `getCurrent`, `getTask`, `listTasks`, `listPersonTasks`; у дел — `current`; `getHistory` — и о задаче |
| `:28, 29, 33` | держать и `taskId`; третий `object` — `task`; ссылка на новый лист |
| `:67, 73, 75` | `TASK_NOT_FOUND`; от прежнего сервиса: новая операция — `OPERATION_NOT_FOUND`, `current` у `createProject` — `INPUT_VALIDATION` |
| `:84, 86` | события и задачи; порядок из п. 6 |
| `connect-answers.md:33` | `label` — и у `TASK_…`; рядом: `assignee.how` и `at`, `left`, `vacant`, `closed.projectId`, `became` задачи (не `closed.became` дела), `waits` и `fromTask` в истории |
| `connect-projects.md:3, 82, 88` | закрыть дело можно, если нет и открытых задач |
| `:39` | `giveOwnPolis`: открытые задачи цели — `PROJECT_INSIDE_OPEN` с `tasks`; цель из «Текущих» уходит в «Дела» |
| `:54` | смена вида: открытые задачи остаются в полисе |
| `:92–97, 104` | сейчас неверно: держат ещё задачи, а **у цели — её собственные**. Перечень `tasks`: выполняет исполнитель или организатор, отменяет и перемещает автор или организатор. Прочие перечни бывают пусты |
| `:101` | в закрытом полисе открытую задачу можно закрыть, завести — `POLIS_CLOSED` |
| `connect-actions.md:3, 11–31` | строки девяти действий задачи и `moveProject` |
| `:33, 54` | у задачи управляющий полис и хозяин — тот, где она стоит |
| `:42` | причина обязательна у `declineTask`, `cancelTask`, `assignTask`; у остальных новых поля нет |
| `:45` | `text` задачи — строка до 500, до 4000 — `text` у `correctWords` |
| `:70` | приложение без человека задачи не ведёт — `ACCESS_DENIED`; сначала проверь пробой |
| `connect-repeat.md:17, 59` | `taskId`, `TASK_ID_TAKEN` |
| `:23–51` | «уже так» — таблица ниже |
| `:53, 65–75` | опоздавшие `assignTask`, `changeTask`, `moveTask`, `moveProject` вернут прежнее, `assignTask` ещё и снимет взявшего: сначала `getTask` или `getProject` |
| `connect-build.md:60–64` | в примерах памяти задач и «Текущих» нет, их заводят действием |
| `connect-past.md:21–25` | у задач дня `happened` нет |
| `commands.md:32, 68` | история и о задаче; примеры `createTask`, `getCurrent` |
| `deploy.md:89` | после таблицы — возврат на `v0.11.0`, раздел «Возврат» ниже |
| `docs/engines/projects.md`, `docs/polis-and-delo.md`, `docs/responsibility.md:69` | сверить: построенное не названо будущим |

| Повтор | «Уже так» |
|---|---|
| `createTask` | `TASK_ID_TAKEN` |
| `takeTask` | `TASK_TAKEN`, `assigneeId` — свой |
| `completeTask`, `cancelTask` | `TASK_CLOSED`, `state` — свой |
| `declineTask` | `TASK_ALREADY_DECLINED` или `TASK_CLOSED` с `declined` |
| `assignTask`, `changeTask`, `moveTask` | `TASK_NOTHING_CHANGED` |
| `moveProject` | `PROJECT_NOTHING_CHANGED` |
| `turnIntoGoal` | `TASK_CLOSED` с `projectId`; `getProject` по нему — `PROJECT_NOT_FOUND` — повторить |

`CHANGELOG.md`, «Готовится»: вводный абзац с порядком подъёма, ссылки на гайды, точное правило возврата. Версию в заголовке и тег в `connect.md:41` не трогай: это выпуск.

## Пробы

Всё во временном каталоге, люди вымышленные, порты не 4530. **Ловушка стенда:** `ask` даёт предсказуемые `requestId`, второй запуск клиента получит `REQUEST_CONFLICT`; передавай пятым аргументом `Trace.fromRequest({ requestId: crypto.randomUUID(), channel: { name: 'cli' } })`.

**А. Прежний клиент → новый сервис (К10).** Клиенты `v0.11.0` и `v0.10.0`. Чтения — до первой задачи и после: все шесть состояний, цель в «Текущих» и из задачи.

| Вызов | Ждём |
|---|---|
| все чтения договора, кроме строк ниже | прежние поля те же; новых не видно |
| прежние действия с повтором | как были |
| закрыть цель с задачей | `PROJECT_INSIDE_OPEN`, перечни пусты |
| `giveOwnPolis` такой цели | `SERVER_INTERNAL`, ничего не записано |
| `getHistory` по `taskId` | `SERVER_INTERNAL` |
| история перемещённой цели | `changed` с пустым `was` |

Ещё `v0.9.0`, он в `main` u7-dev: только чтения; исходник — в записи его выпуска, `work/archive/`. У `v0.10.0` `PROJECT_INSIDE_OPEN` сверь по его договору. Каждый новый отказ `TASK_…` вызови новым клиентом: код и поля те, что в гайде.

**Б. Новый клиент → сервис `v0.11.0`:** новые операции — `OPERATION_NOT_FOUND`, `current` — `INPUT_VALIDATION`, прежнее работает.

**В. Установка по гайду.** Собери пакет из состава `files` и поставь в пустое приложение, `single` и `monorepo`: `tsc`, `docs gen --check`, рецепты нового листа дословно, ссылки внутри пакета целы.

**Г. Копия u7-dev** (`/home/nur/dev/u7-dev/u7-dev`, ветка `polis-0.10`; оригинал только читать): `git archive` во временный каталог, прежний тег → его тесты, затем новый пакет → `tsc`, тесты. Сломалось — список правок для соседа.

**Д. Сквозной сценарий К1–К9** одним файлом через `consumer`: каждый критерий — успех, отказ чужому, повтор; в конце `getHistory` по задаче.

## Снимок и выкатка

`backup.sh` — с заглушкой SDK: `BACKUP_SDK_DIR` указывает на каталог с `lib/backup-contract.sh`, в нём `bc_begin`, `bc_new_snapshot`, `bc_finalize`, `bc_verify_snapshot`; `manifest.json` содержит `files[].path`.

1. Данные `v0.11.0`, файла задач нет: снимок — 0, «задач — 0»; повтор — 10.
2. Задачи во всех состояниях: снимок считает их; удалил одну из копии — 1, «пропали записи»; испортил файл — 1; оборвал посередине — недоделанного снимка нет.
3. `readable()` на тех же данных — 0; испорченная задача и событие задачи незнакомого вида — не 0.
4. `deploy.sh` целиком — во временном клоне, `pm2` заглушкой в `PATH`, свой `PM2_HOME`, `refs/remotes/origin/main` на проверяемом коммите, порт 4530 свободен. С `v0.11.0` на новую: первый снимок делает **прежний** скрипт. Обратно: снимок делает новый; следующие, прежним, — без задач.

## Возврат на `v0.11.0`

Проверено, повтори через `readable()` версии `3d0fc90`:

| Данные | Прочтёт |
|---|---|
| задачи есть, в «Текущих» целей нет и не закрывалось | да |
| цель в «Текущих», поставлена или сделана из задачи | нет, ни одного дела |
| её вернули в «Дела» | снова да |
| она закрыта в «Текущих» | нет, и навсегда: закрытую не переместить |

`CHANGELOG.md` говорит «до первой цели в „Текущих“» — уточни. Проверь и запиши в `deploy.md`: `v0.11.0` задач не видит и, вероятно, закроет цель с открытой задачей; что ответит вернувшаяся новая версия. Перед первой такой целью — `backup.sh manual`.

## Копия живых данных — делает координатор

Исполнитель только даёт команды в «Сдаче». Копия снимка — во временный каталог, прежний и новый сервис на разных портах: чтения совпали, `readable()` — 0, задача и цель в «Текущих» ставятся. В отчёт — числа и id; копию потом удалить.

## Осталось от фаз 1–4

- Обрыв `turnIntoGoal` проверен только сбоем подделки: вложи в файлы «задача `became`, цели нет» — повтор заводит цель.
- Не чинить, назвать в «Сдаче»: `current` вместе с `ownPolisId` в файле роняет чтение всех дел; `became` без `projectId` схема пропускает; причину закрытия задачи не исправить.
- Настоящего SDK `server-ops` на этой машине нет — проверит выкатка.

## Критерии приёмки

1. Каждая строка таблиц «Гайды» закрыта; каждый отказ и пример гайда запущен, вывод — в «Сдаче».
2. Каждая проба: команда → ожидали → вышло; не запускалась — сказано.
3. `git diff --stat` — только документы, `package.json` и этот файл.
4. Гейт: проверки `bun run check`, потом тесты четырьмя частями, не разом, — чисто.
5. Свои процессы остановлены, временное удалено.

**Не сходится:** гайд разошёлся с кодом — верен код; код с инвариантом — координатору.

## Сдача

**Готово.** Гайды, `package.json`, `docs/index.md`, `CHANGELOG.md`; код не менялся, ошибок кода пробы не нашли. Данные и люди вымышленные, живых не касался.

### Пробы

Деревья — `git archive` тегов и `d3c8fab`, сервис — в отдельном процессе или стендом `LiveService` по HTTP. Прежний v0.11.0 — `3d0fc90`.

| Проба, чем запущена | Ожидали | Вышло |
|---|---|---|
| А. `bun test connect/src` прежнего тега против нового сервиса | проходят | v0.11.0 — 84 из 84, v0.10.0 — 81 из 81, v0.9.0 — 53 и 3 падения: те же три и против v0.11.0 |
| А. Все чтения до первой задачи, старый сервис и новый | одинаковы | v0.11.0 — 96, v0.10.0 — 96, v0.9.0 — 90 чтений, расхождений 0 |
| А. Чтения после задач всех шести состояний, цели в «Текущих», цели из задачи | прежние поля те же | 111, 111, 105 чтений: прежние поля те же, новых не видно |
| А. `getHistory` по `taskId`; история перемещённой цели | `SERVER_INTERNAL`; `changed` с пустым `was` | так |
| А. Закрыть цель с задачей | `PROJECT_INSIDE_OPEN`, перечни пусты | v0.11.0 и v0.10.0 — так, не записано; v0.9.0 — `SERVER_INTERNAL`, кода он не знал и раньше |
| А. `giveOwnPolis` такой цели | `SERVER_INTERNAL`, не записано | v0.11.0 и v0.10.0 — так; новый тег — `PROJECT_INSIDE_OPEN` с `tasks` |
| А. Каждый `TASK_…` новым клиентом; девять действий и `moveProject` без человека | коды и поля гайда; `ACCESS_DENIED` | так |
| Б. Новый клиент → v0.11.0 | `OPERATION_NOT_FOUND`, `current` — `INPUT_VALIDATION`, прежнее работает | так: 13 операций, 93 чтения без расхождений; тесты договора — 80 и 4 падения, все на новых действиях |
| В. `release-tree`, местный тег `v0.12.0-probe.1`, `git+file://`; `dmg-core init` `single` и `monorepo`; `bun run check` | зелёный | зелёный у обоих, 38 тестов; пять примеров `connect-tasks.md` вставлены скриптом из установленного листа и исполнены в памяти |
| В. Ссылки и якоря в пакете скриптом | целы | одна битая, `CHANGELOG.md` → `deploy.md`: убрана; осталось 106, битых 0 |
| Г. Копия u7-dev `e0b2d74`: тег v0.11.0, затем новый пакет | тесты; `tsc`, тесты | 454 из 454 на обоих, `tsc`, `lint`, `arch:check` чисты; `docs gen --check` — 34 расхождения, после `docs:gen` чисто |
| Д. К1–К9 одним файлом: успех, чужой, повтор, `getHistory` | критерии спецификации | 96 проверок, не сошлось 0 |
| Обрыв `turnIntoGoal`: в файле задача `became`, цели нет | повтор заводит цель с тем же id | так; до повтора `getProject` — `PROJECT_NOT_FOUND`, после — `TASK_CLOSED` с `projectId` |
| Примеры `commands.md`; закрытый полис с открытой задачей, командой | ответы гайда | `createTask`, `getCurrent`, `getHistory` — `Ok`; отдать другим, исправить, выполнить — `Ok`, поставить новую — `POLIS_CLOSED` |

| Снимок, выкатка, возврат | Ожидали | Вышло |
|---|---|---|
| `backup.sh`: без задач; повтор; шесть задач | 0, «задач — 0»; 10; считает | так |
| удалена задача или файл задач; файл испорчен; обрыв `TERM` | 1; 1; снимка нет | 1, «пропали»; 1, «не читается»; 143, недоделанного нет |
| `readable()` новой версии: задачи; испорченная задача; незнакомый вид события | 0; не 0; не 0 | 0; 1; 1 |
| `deploy.sh` во временном клоне: v0.11.0 → новая; новая → v0.11.0 без целей в «Текущих»; снова новая | встаёт | 0 каждый раз, задачи на месте |
| он же на v0.11.0, когда цель в «Текущих» | отказ, работает новая | «не читает данные», 1; новая вернулась, `health` отвечает |
| `readable()` v0.11.0: только задачи; цель в «Текущих»; вернули в «Дела» или дали свой полис; закрыта в «Текущих» | 0; 1; 0; 1 | так |

- **v0.11.0 на данных с задачами:** файла задач не трогает, закрывает и цель, и проект с открытой задачей. Вернувшаяся новая версия такие данные читает; задачу внутри закрытой цели можно править, выполнить, отменить и вынести, новую туда не поставить.
- **Снимок прежним скриптом — без задач,** и новый скрипт потом сверяет потери с ним: пропажу задач один раз не заметит. Записано в `deploy.md`.

### Соседу, u7-dev

Правок кода не нужно: тег в трёх `package.json` — `platform/domain`, `runners/assembly`, `runners/bot` — `bun install`, `bun run docs:gen`. По желанию: `history-entry.ts` не знает `current`, и перемещение цели, судя по коду, покажет правкой без перемен; живьём экран не смотрел. Первую задачу и первую цель в «Текущих» — после его подъёма.

### Решено по ходу

- В `connect-projects.md`, «Закрыть проект», два подзаголовка: «Что держит» и «Что с людьми и полисом» — одним перечнем задачи терялись.
- `polis-and-delo.md` и `engines/projects.md` верны: «построено, выйдет со следующим выпуском»; менять — при выпуске. `responsibility.md` поправлен.
- В копии для пробы В раздел «Готовится» переименован в версию: с непустым `release-tree` отказывает.

### Копия живых данных — координатору

Блок запущен на вымышленных данных: `readable` 0 у обеих, 62 чтения, расхождений 0, задача и цель в «Текущих» поставлены, после них `readable` 0. Порты 4611 и 4612; исходный снимок только читается, люди в копии — «Ч0», «Ч1»: сервиса людей не нужно. Первая строка — каталог снимка. Последняя печатает каталог копии: удали его.

```bash
SNAP=<каталог снимка, в нём data/>; REPO=/home/nur/dev/gis-expert/polis; T=$(mktemp -d)
for v in old:3d0fc90 new:polis-tasks; do d=$T/${v%:*}; mkdir -p $d
  git -C $REPO archive ${v#*:} | tar x -C $d; cp -r $SNAP/data $d/data; (cd $d && bun install --frozen-lockfile < /dev/null)
  bun -e 'const d=process.argv[1]+"/data/", all=await Bun.file(d+"polis.polis.json").json();
    const ids=[...new Set(JSON.stringify(all).match(/"(?:leaderId|personId)":"[^"]+/g).map((s)=>s.split(":\"")[1]))];
    await Bun.write(d+"users.json", JSON.stringify(ids.map((uuid,i)=>({uuid,name:"Ч"+i,telegramId:i+1,createdAt:0}))))' $d < /dev/null
  # читает ли версия данные: проверка из её же deploy.sh; 0 — читает
  sed -n '/^readable() {/,/^}/p' $d/scripts/deploy.sh | sed -n "/-e '/,/'\$/p" | sed "1d;\$s/'\$//" > $d/readable.ts
  (cd $d && bun readable.ts < /dev/null > readable.log 2>&1; echo "readable ${v%:*}: $?")
done
(cd $T/old && APP_MODE=development APP_DATA_DIR=data APP_PORT=4611 exec bun runners/service/src/main.ts < /dev/null > svc.log 2>&1) & OLD=$!
(cd $T/new && APP_MODE=development APP_DATA_DIR=data APP_PORT=4612 exec bun runners/service/src/main.ts < /dev/null > svc.log 2>&1) & NEW=$!
sleep 5; curl -s http://127.0.0.1:4611/health; echo; curl -s http://127.0.0.1:4612/health; echo
cat > $T/new/connect/src/live-copy.ts <<'TS'
import { Trace } from 'dmg-core';
import { consumer } from './consumer.fixture';
const at = (port: number, app = 'u7-dev') => consumer({ url: `http://127.0.0.1:${port}`, app }) as any;
const [old, now] = [at(4611), at(4612)];
const t = () => Trace.fromRequest({ requestId: crypto.randomUUID(), channel: { name: 'cli' } });
let [reads, diff] = [0, 0];
const both = async (m: string, u: string, input: object) => {
  const [a, b] = [await old.ask(m, u, input, undefined, t()), await now.ask(m, u, input, undefined, t())];
  const [x, y] = [a, b].map((r: any) => JSON.stringify(r.ok ? r.value : [r.error.code, r.error.payload]));
  reads++; if (x !== y) { diff++; console.log('разошлось', m, u, JSON.stringify(input)); }
  return b.ok ? b.value : [];
};
const polises = await both('polis', 'listPolises', {});
await both('apps', 'listApps', {});
for (const { polisId } of polises) {
  await both('polis', 'getPolis', { polisId, nested: true });
  await both('polis', 'getParticipants', { polisId });
  await both('history', 'getHistory', { objectId: polisId });
  const projects = await both('projects', 'listProjects', { polisId });
  for (const { projectId } of projects) {
    await both('projects', 'getProject', { projectId });
    await both('history', 'getHistory', { objectId: projectId });
    await both('labor', 'getProjectWork', { projectId });
    await both('labor', 'listWork', { projectId });
  }
}
console.log({ polises: polises.length, reads, diff });
const home = polises.find((p: any) => !p.closed && !p.parentId);
const { leader } = (await now.ask('polis', 'getPolis', { polisId: home.polisId }, undefined, t())).value;
const me = leader.personId;
const mine = at(4612, home.ownerApp ?? 'u7-dev');
const act = async (u: string, input: object) => { const r = await mine.ask('projects', u, input, me, t()); console.log(u, r.ok ? r.value : r.error.code); return r.ok ? r.value : {}; };
await act('createTask', { polisId: home.polisId, text: 'Проба копии', assigneeId: me });
await act('createProject', { polisId: home.polisId, name: `Проба ${Date.now()}`, result: 'Проба', managerId: me, current: true });
const { goals, tasks } = await act('getCurrent', { polisId: home.polisId });
console.log({ goals: goals?.length, tasks: tasks?.length });
process.exit(0);
TS
(cd $T/new && bun connect/src/live-copy.ts < /dev/null)
(cd $T/new && bun readable.ts < /dev/null > readable.log 2>&1; echo "readable new после записи: $?")
kill $OLD $NEW; wait $OLD $NEW; echo "удалить копию: $T"
```

### Не закрыто и не проверено

- **`current` вместе с `ownPolisId` в файле** роняет чтение всех дел: записать такое может только рука.
- **`became` без `projectId`** схема пропускает.
- **Причину закрытия задачи** не исправить: `correctWords` — только о делах.
- **После обрыва `turnIntoGoal`** в истории задачи нет записи `became`: событие пишется после перемены, повтор его не добавляет. У цели `fromTask` есть.
- **Настоящего SDK `server-ops` и `pm2` здесь нет** — были заглушки; проверит выкатка.
- **Не запускалось:** приложение на наименьшей `dmg-core` из `peerDependencies` и установка по тегу с GitHub — это шаги выпуска; экраны u7-dev живьём.
- **SIGKILL между записями** не повторял: проверен на ревью.
