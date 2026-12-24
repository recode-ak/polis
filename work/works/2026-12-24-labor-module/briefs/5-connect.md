# Ф5: бот читает проекты и работу

**Назначение:** заказ фазы 5. Критерий 17 [spec](../spec.md); «Ф5» [плана](../plan.md). Образец всего — «Полис» в пакете (D-PL-28).

## 1. Цель и режим

Приложение компании подключает из `open-polis` «Проекты» и «Труд» так же, как «Полис»: живой сервис или примеры в памяти, код не меняется. Режим — новое поведение.

## 2. Границы

**Трогаем:** договоры чтения в `platform/domain/src/{projects,labor}`; примеры в `backend/{projects,labor}`; `backend/app` (база в памяти); `connect/`; список `OPEN` в `runners/service/src/polis-server.ts`; `files`, `exports`, `dependencies` корня, `bun.lock`; гайд, `CHANGELOG`, слова об открытом в документах.

**Не трогаем:** операции, поля и агрегаты «Проектов» и «Труда»; запись и `artifacts` снаружи; прочее в `runners/`, `data-lock`, настройки (Ф4); версию и тег.

**Места старого знания** — `git grep -nE 'три чтения|чтения «Полиса»|открыт[ыо]? (только|наружу|другим)|компании в памяти|подключить компани' -- ':!work' ':!bun.lock'`: `docs/guides/commands.md` «Сервис», `docs/index.md`, `docs/product/people/common.md`, `docs/decisions.md` (D-PL-28), гайд; границы модуля — `platform/domain/docs/projects.md`.

## 3. Было → станет

Снаружи `projects` и `labor` — `OPERATION_NOT_FOUND` → шесть чтений, гостю и человеку. Пакет несёт «Полис» → ещё `projects`, `labor`, `artifacts` и `be-app`.

## 4. Что уже есть

- Две формы одной операции: `polis/uc/get-polis.uc.ts` — общая часть, внутренняя с `calls`, внешняя без.
- `ExternalPolisModuleDef`, `remoteModule`, `PausedTransport`, `CompaniesTransport`, `CompanyExamples`, `PolisMemoryRepo` — повторяем.
- Хранилища «Труда» и «Артефактов» в памяти — те же `SqliteRepo` на `:memory:`. `found()` отдаёт `[]`, когда файла нет (`backend/app/src/sqlite-repo.ts`), — для `:memory:` это неверно, правим. Фейки `*.repo.fake.ts` в пакет не входят.
- Молчащий сервис людей стоит `getProjectWork` одного срока, а не суммы: у подключения `open-users` своя пауза (`service-pause.ts`).
- Долг по узлам: записей не трогаем.

## 5. Контракты

**Входы пакета.** `open-polis/projects`: `ProjectsModuleDef`, `GetProjectUcDef`, `ListProjectsUcDef`, `GetProjectHistoryUcDef`, `ProjectErrors`, `PolisErrors`. `open-polis/labor`: `LaborModuleDef`, `GetProjectWorkUcDef`, `ListWorkUcDef`, `GetWorkUcDef`, `WorkErrors`, `ProjectErrors`, `PolisErrors`.

**Договоры** — `ExternalProjectsModuleDef`, `ExternalLaborModuleDef`: `external`, без `calls`, ER и Job; `dependsOn` — те, чьи отказы договор отдаёт: у «Проектов» «Полис», у «Труда» оба (ARC-04 у приложения); операции `visible: false` (иначе UI-11 у приложения с экранами). Описание «Проектов» говорит: всё заведённое — цели; проект как автономная команда появится позже новыми необязательными полями (176–178).

**Подключение** (`open-polis/connect`): `projects(source)`, `labor(source)` рядом с `polis(source)`; `source` — тот же `OpenPolisSource`. В память добавлено `projects?: readonly ProjectExample[]`; помощник `project({ … })`. `down` действует на все три. Пауза после сбоя — своя у каждого модуля.

**Пример:**

```ts
project({ projectId, polisId, name, result, manager: personId,
  stages: [{ name, result, check, state: 'started' }],
  work: [{ workId, person: personId, at, minutes, topic, phrase, stage: 1 }] })
```

Ещё по желанию: `customer`, `due`, `since` у проекта, `due` у стадии, `blocker` у записи. `state` — `next` (по умолчанию), `started`, `submitted`, `accepted`; слова сдачи и приёмки — «Пример», принял руководитель, `basis: own`. Запись — один ход с репликой человека: агент `minutes`, человек 15 минут (правило «Труда»). Стадию записи называет автор номером по порядку.

| Неверный пример | Отказ сборки |
|---|---|
| поля нет, лишнее, не тот вид, пустая строка | `open-polis: негодный пример проекта\|записи «…»: <поле> — …` |
| компании нет; `manager`, `person` не в компании | то же: `polisId`, `manager`, `person` |
| `projectId`, имя в компании, `workId` заняты | то же |
| `stage` вне плана | то же: `stage` |

## 7. Случаи

По порядку, пачкой по слою: тесты → красный → код.

| # | Случай | Уровень |
|---|---|---|
| 1 | снаружи `projects` читается; `findProjectsByRepos`, `createProject`, `hideWork`, `artifacts.*`, люди — `OPERATION_NOT_FOUND`; шесть чтений отвечают по HTTP | `polis-server.test.ts` |
| 2 | договоры: внешние, по три чтения, никого не зовут, не `visible`; «цели» названы | `connect` |
| 3 | пример → проект со стадиями в каждом состоянии, людьми и историей; отказы таблицы с именем и полем | `backend/projects` |
| 4 | пример → запись: время, стадия, текст; отказы таблицы | `backend/labor` |
| 5 | гость в памяти читает проект, список, историю, сводку, записи, запись; времени и стадии ждём числами | `connect` |
| 6 | нет `projects` — список пуст; `PROJECT_NOT_FOUND`, `WORK_NOT_FOUND`; `down` — `SERVICE_UNAVAILABLE`; `production` — отказ | `connect` |
| 7 | живой сервис и память на одних данных отвечают одинаково (у записи — кроме когда и чем разобрано) | `connect`, живой |

Не повторяем: правила операций — тесты `backend/*`; паузу — `paused-transport.test.ts`. Мутации — нужны: ветвления в примерах и `sqlite-repo`.

## 8. Приёмка

Критерий 17: приложение в пробной установке (commands.md, «Выпуск пакета», п. 3; профили `single` и `monorepo`) читает проект и сводку у живого сервиса и в памяти — ответы одинаковы; запись и `artifacts` снаружи — `OPERATION_NOT_FOUND`. Правила: ARC-02, MAN-03, TST-07.

## 9. Документы

Гайд: что спросить, установка (два файла договора, `biome.json`, `AppDef`), примеры, отказы, ловушки, «всё заведённое — цели». `CHANGELOG` «Готовится»: сначала сервис, потом тег. Остальное — п. 2.

## Доступ

Открывается чтение того, что уже открыто гостю в polis, на `127.0.0.1`. Слов сессий в ответах нет; `artifacts` не открыт.

## 11. Не покрыто платформой

Нет.

## Комнаты, риски

Одна комната. Риск: забытый в `files` каталог — ловит только проба установки.

## Решено без человека

| Вопрос | Выбрано | Как переиграть |
|---|---|---|
| где примеры проектов | то же `source`, поле `projects` | дёшево до тега |
| репозитории, закрытие, скрытие в примерах | нет | поле позже |
| версия | не поднята; предлагаю `0.3.0` при выпуске | — |

## Вердикты

- **tech-lead:** согласен — образец один, операции не меняются, общий с Ф4 только `OPEN`.
- **test-designer:** согласен — у каждого критерия случай, уровень нижний.
- **developer:** согласен — бриф выполним без spec.
