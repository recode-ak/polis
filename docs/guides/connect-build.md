# Собрать источник open-polis

**Назначение:** откуда приложение берёт open-polis — живой сервис или примеры в памяти, — как написать примеры и чего в них не бывает, как тестировать. Установка, вызов и сбой — [подключить open-polis](./connect.md).

---

## Источник

Поле в `AppEnv` (`app.types.ts`) — `readonly openPolis: OpenPolisSource;`, строки в списке модулей `ApiApp` (`app.ts`) — `polis(env.openPolis)`, `projects(env.openPolis)`, `labor(env.openPolis)`, `reports(env.openPolis)`, `questionnaires(env.openPolis)`, `activities(env.openPolis)`, `history(env.openPolis)`, `apps(env.openPolis)`; имена — из `open-polis/connect`. Источник один на все, собирает его раннер (`url` — из его окружения, нет — пример в памяти):

```ts
import { company, type OpenPolisSource, project } from 'open-polis/connect';

const anna = 'a41d9e07-58c2-4f3b-8b6a-7d20c95e13f8';
const boris = 'c7b2f630-1e94-4d58-a0f7-94e6b83a5d21';
const workshop = '3f0c8a52-6d1e-4b7a-9c35-2e8f41d07b96';

const openPolis: OpenPolisSource = url
  ? { url, app: 'shop' }
  : {
      companies: [
        company({
          polisId: workshop,
          name: 'Мастерская',
          description: 'Чиним мебель',
          voicePath: 'Сделать дело, которое приняли.',
          leader: { personId: anna, name: 'Анна' },
          members: [{ personId: boris, name: 'Борис', voice: true }],
        }),
      ],
      projects: [
        project({
          projectId: 'e95a3c18-7f46-42d0-b8e1-03c7d6fa492b',
          polisId: workshop,
          name: 'Сайт',
          result: 'Заказы приходят с сайта',
          manager: boris,
          work: [
            { workId: '5b2d9f40-3a1c-4e87-b6d5-90c4a7e1f238', person: boris, at: Date.UTC(2027, 0, 11, 9), minutes: 40,
              topic: 'Форма заказа', phrase: 'Форма отправляет заказ' },
            { workId: '7c6e1a85-d2f4-4b39-8e07-41f5c9b3a062', person: anna, at: Date.UTC(2027, 0, 12, 14), minutes: 10,
              topic: 'Оплата', phrase: 'Выбрали, кто принимает оплату', blocker: 'Нет договора с банком' },
          ],
        }),
      ],
    };
```

| Источник | Когда |
|---|---|
| `{ companies, projects?, app?, down? }` | разработка и тесты: всё в памяти, отвечают те же модули, что у сервиса. В `production` — отказ сборки |
| `{ url, app }` | живой сервис на этой же машине: на сервере — `http://127.0.0.1:4530`. `app` — имя твоего приложения, буква в букву как в `listApps`: по нему polis узнаёт хозяина, и под ним записано то, что приложение сделало само. Имени там нет — сервис ответит и так, но полис с хозяином изменить не даст. Как запустить сервис у себя — `docs/guides/commands.md` репозитория polis, «Сервис» |

Смена источника кода не меняет.

- **У компании обязательны** `polisId`, `name` и `leader`; uuid — настоящие. `since` — день регистрации, без него — день сборки. Руководителя в `members` не пиши: он организатор и с голосом всегда. Остальным организаторам — `organizer: true` и `voice: true`: без голоса — отказ при сборке. Человек без `name` — такой, кого сервис людей не знает. Полис внутри — ещё один `company` ниже родителя, с `kind` и `parentId`. Хозяин — `ownerApp`, имя из `listApps`; назван — назови и `app` источника, иначе менять этот полис нельзя.
- **У проекта обязательны** `projectId`, `polisId` (компания из `companies`), `name`, `result` и `manager` — `personId` руководителя или члена. По желанию `customer`, `due` (`'2027-06-01'`), `since`. Проект в примере открыт и без своего полиса: такой заведи действием — [как](./connect-projects.md#проект-со-своим-полисом). [Участников](./connect-actions.md#участники-набор-итог) и [принимающего](./connect-projects.md#принимающий) в примерах тоже нет, их заводят так же, как и [задачи и цели в «Текущих»](./connect-tasks.md), и [отчёты](./connect-reports.md); [день события](./connect-past.md) — тоже действием.
- **У записи обязательны** `workId`, `person`, `at` (начало, мс), `minutes` — сколько работал агент, `topic`, `phrase`. `blocker` — что мешает. Слова — как их запишет сервис: одна строка с одиночными пробелами, `topic` до 60 знаков, `phrase` и `blocker` до 200.
- **Действия исполняются и в памяти** — до перезапуска; у модулей одного источника компания общая, и история видит их записи сразу. Принять можно только того, кто назван в примерах, хоть в другой компании. Очереди у памяти нет: два действия разом об одном — и одно ответит `VERSION_CONFLICT`, у сервиса они идут по одному.
- **Время записи в примере** — как у реплики из разговора, где есть ещё реплики: человеку 15 минут, агентам то, что сверх них. Единственная реплика сессии у сервиса времени человека не даёт; такую запись, как и работу без реплики, в памяти не показать.
- **Чего в памяти не бывает:** записей без `text`, скрытых (и `hidden` в сводке), `text.details`, вырезанного (`cut` пуст), `waiting` и «идёт» по незаписанному, `time.remote`, проектов, закрытых с самого начала, и работы вложенных целей: пример — верхнее дело, вложенную заводят действием, `addGoal`, а записей ей не дать. `recordedAt` здесь — конец работы, поэтому и `late` не такое, как у сервиса. Эти ветки проверяй на живом.
- **Негодный пример** — исключение при сборке, с именем компании или проекта и полем; негодный `url` (нужен с `http://`) и пустой `app` — тоже.

## Тесты

- **Своя операция** — `StubFacade(ProjectsModuleDef)` из `dmg-core/testing`.
- **Сборка целиком** — `{ companies: [company({ … })], projects: [project({ … })] }`; тестам сборки и раннера, которым компания не нужна, — `openPolis: { companies: [] }`.
- **Сбой по заказу** — `down: true`: каждый вызов отвечает `SERVICE_UNAVAILABLE`. Команда, которая пишет в polis, обязана отказать, а у тебя — ничего не записаться. Поле читается при каждом вызове: сними его у того же объекта — «сервис» ожил.
- **Своя сверка** — в памяти, с настоящими модулями: компания с `ownerApp`, `app` источника — то же имя. Прогони её дважды: второй раз `opened: 0` и `closed: 0`; закрой дело у себя — и она закроет одну. Имена не совпали — вся сверка уйдёт в `refused`, `ACCESS_DENIED`.
- **Срок анкеты** — `closeDueRounds(source)` из `open-polis/connect`: расписания в памяти нет, а живой сервис зовёт это раз в минуту. Сдвинь часы приложения за `expiresAt`: круг закрыт уже при чтении, а задачи снимет вызов. `source` — тот же объект, что отдан модулям.
- **[События](./connect-app-tasks.md#события)** источник в памяти не шлёт, положи своё — шину заменяет `MemoryFeed`:

```ts
const feed = new MemoryFeed({ clock, logger, alive: [polisEvents.name] });
const feeds = new FeedReader({ ...reader, feed }); // reader — остальное, как в приложении
await feeds.catchUp(); // подключились: resync прошёл
const about = { app: 'shop', projectId, polisId, goalId };
await feed.put(polisEvents.name, testEnvelope(ProjectNoticeEvents.nestedAwaits, about), { app: 'shop' });
await feeds.catchUp(); // подписчик услышал
```

`context` у `ApiApp` и `FeedReader` — один, с `bus: new InProcEventBus(logger)`: шина из `testAppContext` только записывает.
