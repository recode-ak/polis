# Бриф Ф1: пакет с компанией в памяти

**Назначение:** заказ исполнителю первой фазы: договор «Полиса», подключение `open-polis/connect`, компания в памяти и пакет, который ставится по тегу. Что и зачем — [spec](../spec.md); устройство — [план](../plan.md#устройство), разделы 1–4.

## Цель и режим

u7-dev ставит `open-polis` по тегу, пишет строку в сборке и зовёт `getPolis`, не дожидаясь сервиса (SC-1, SC-5; КП-1, КП-2, КП-8). Режим — новое поведение; ответы и отказы существующих операций прежние, кроме порядка `listPolises`. Комната одна, пишущая; ритм — по одному, у негодных примеров — пачкой.

## Границы

**Трогаем:** [getPolis](../../../../docs/state/polis/polis/getPolis.md), [getPolisHistory](../../../../docs/state/polis/polis/getPolisHistory.md), [listPolises](../../../../docs/state/polis/polis/listPolises.md) — манифесты, у списка и порядок; `backend/polis` — примеры; новый `connect/`; корневой `package.json`; тег `open-users`.

**Не трогаем:** агрегат, хранение, право, `runners/*` (кроме тега `open-users`), «Проекты». Живой сервис, замок, `/health` — Ф2.

**Признаки мест правки:** `git grep -n 'v0\.1\.1\|@polis/polis'` — тег `open-users` и имя корня; `git grep -ni 'порядке файла\|порядок списка\|D-DEBT-5'` — порядок; `git grep -n 'runners/\*'` — перечни каталогов, куда добавить `connect`.

## Было → станет

| Было | Станет |
|---|---|
| polis не поставить и не позвать из другого приложения | пакет `open-polis`: `open-polis/polis` — договор, `open-polis/connect` — подключение |
| описание операции одно | два из общей части: внутреннее и договор |
| `listPolises` — в порядке файла, правка переставляет | в порядке регистрации |

## Что уже есть

- `remoteModule`, `ModuleApi`, `HttpCommandTransport`, `CommandEndpoint` — `node_modules/dmg-core/src/app/index.ts`; допуск, вход и ответ по схеме проверяет `remoteModule` (`src/app/remote/remote-module.ts:46-75`).
- Образец — `src/connect/users.ts` пакета `open-users`: источник — union, `production` — исключение при сборке.
- Модуль целиком — `createPolisModule`, репозиторий — `PolisJsonRepo`; люди в памяти — `users({ people })`, `person()`.
- Порядок по дню регистрации — `backend/projects/src/project/uc/list-projects.uc.ts`, `execute`.
- Поля примера — из входов операций (`RegisterPolisUcDef.input`, `SetVoicePathUcDef.input`, `AcceptMemberUcDef.input`) и `PersonVo`: своих проверок текста пример не заводит.
- Долг: D-DEBT-5 закрываем; C-DEBT-1, C-DEBT-2, C-DEBT-3 — Ф2.

## Контракты

**Домен.** `ExternalGetPolisUcDef`, `ExternalGetPolisHistoryUcDef`, `ExternalListPolisesUcDef` — рядом с внутренними, без `calls`; `visible: true` только у `getPolis`. `ExternalPolisModuleDef` — имя `polis`, подпись «Полис (open-polis)», `external: true`, без `dependsOn`. Все четыре — в `polis/contract.ts`.

**`open-polis/polis`** (`connect/src/polis.ts`): `PolisModuleDef`, `GetPolisUcDef`, `GetPolisHistoryUcDef`, `ListPolisesUcDef`, `PolisErrors`.

**`open-polis/connect`** (`connect/src/index.ts`):

```ts
polis<U extends Identified>(source: OpenPolisSource): ModuleFactory<U>
company(example: CompanyExample): CompanyExample
type OpenPolisSource = ServiceSource | CompaniesSource
type ServiceSource = { url: string; app: string }
type CompaniesSource = { companies: readonly CompanyExample[]; down?: boolean }
type PersonExample = { personId: string; name?: string }
type CompanyExample = {
  polisId: string; name: string; description?: string; voicePath?: string;
  leader: PersonExample; members?: readonly (PersonExample & { voice: boolean })[];
  since?: Timestamp;
}
```

- **Оба источника — транспорт** под одним `remoteModule`: HTTP или малый `ApiApp` с настоящим модулем. Путь ответа после транспорта общий, поэтому «те же ответы» верны по построению.
- **`backend/polis`** отдаёт `CompanyExamples` — записи и люди из примеров — и `PolisMemoryRepo`: тот же `PolisJsonRepo`, а строки не в файле. Второй реализации выборок нет.
- `down` читается на каждом вызове: тест ломает и чинит сервис посреди сценария.
- Живой источник ждёт 5 с.
- Основание приёма в истории примера — «Пример».

| Неверное объявление | Отказ |
|---|---|
| `companies` в `production` | исключение сборки: «нужен адрес сервиса» |
| поле не по схеме, лишнее, нет обязательного | исключение сборки: имя компании, путь поля, причина |
| человек дважды в `members`, руководитель в `members` | то же, `POLIS_ALREADY_MEMBER` |
| один `polisId` у двух; имя занято другой | то же, `polisId` или `POLIS_NAME_TAKEN` |
| один человек назван по-разному | то же, с обоими именами |
| `url` не адрес, пустой `app` | исключение `HttpCommandTransport` как есть |

**Корневой `package.json`** — по плану, раздел 1; `version` — `0.1.0`.

## Случаи

| # | Случай | Где |
|---|---|---|
| 1 | список: записи лежат не по порядку — ответ по дню регистрации | `list-polises.uc.test.ts` |
| 2 | договор: три чтения, внешний, без `calls` и `dependsOn`, на экран — только `getPolis` | `connect`: снимок состояния внешнего модуля polis не показывает |
| 3 | пример → компания: всё задано; только обязательное; день по часам; человек без имени | `company-example.test.ts` |
| 4 | негодный пример: строка таблицы выше — строка теста | там же |
| 5 | гость читает компанию из памяти: по uuid, по имени, список, история; лог пуст | `connect` |
| 6 | компании нет — `POLIS_NOT_FOUND`; `down` — `SERVICE_UNAVAILABLE` у всех трёх, починили — отвечает | `connect` |
| 7 | `production`, негодный пример — отказ сборки | `connect` |
| 8 | та же компания, заведённая операциями за настоящим HTTP, — три ответа равны памяти | `connect` |
| 9 | живой: `POLIS_NOT_FOUND`; связи нет — `SERVICE_UNAVAILABLE`; ответ через 3,5 с принят | `connect` |

**Не повторяем:** поведение операций, разбор входа, транспорт — их тесты в модуле и в `dmg-core`. Мутации нужны: новые ветвления в примерах и подключении.

## Критерии

- КП-1: дерево выпуска (`dmg-core release-tree`) по тегу локального git-адреса в чистых `dmg-core init` `single` и `monorepo` со своей операцией, которая зовёт `getPolis`, и в копии u7-dev с экраном, который его зовёт: `bun run check` зелёный, копия `dmg-core` одна.
- КП-2: случаи 3–8. КП-8: на копии открыт второй модуль; клиент сменил только тег — гейт зелёный.
- `bun run check` зелёный; до фазы, на `8b71c74`, — 740 тестов.
- Правила: MAN-05, MAN-06, MAN-15, ARC-02, ARC-04, ARC-14, ARC-15, TST-07, ERR-01.

## Документы

| Лист | Что |
|---|---|
| `docs/guides/connect.md` — новый, едет в пакете | установка, сборка, примеры, вызов, сбой, тесты, ловушки |
| `CHANGELOG.md` — новый | `0.1.0` |
| `docs/index.md` | ссылки на оба |
| `docs/guides/commands.md` | «Выпуск»; подъём `open-users` — мест стало больше |
| `docs/decisions.md` | D-PL-28; уточнение имени в D-PL-2 |
| `docs/roadmap/debt.md` | D-DEBT-5 снят; триггер D-DEBT-6 — «вход, открытый записи» |
| `docs/roadmap/users.md` | тег `open-users` |
| `platform/domain/docs/polis.md` | «Границы»: договор наружу |
| `docs/state/` | `bun run docs:gen` |

## Риски

- `file:` держится на том, как ставит Bun: проба установки — перед каждым тегом.
- Тест на 3,5 с удлиняет гейт: ждать меньше нельзя — предел `dmg-core` по умолчанию 3 с.

## Решено без человека

| Вопрос | Выбрано | Как переиграть |
|---|---|---|
| где собирается приложение в памяти | в `connect/`: сборка знает `open-users`, реализация модуля — нет | перенести в `backend/polis` |
| человек с именем в одном примере и без имени в другом | известен везде: сервис людей один | отказ |
| две компании в одну миллисекунду | порядок хранения | вторым ключом — uuid |

## Вердикты

- **tech-lead:** согласен — границы, контракты и образцы сверены с кодом на `8b71c74`.
- **test-designer:** согласен — у каждого критерия есть случай; КП-1 и КП-8 — прогоны, не тесты.

## Сдача

Не начата.
