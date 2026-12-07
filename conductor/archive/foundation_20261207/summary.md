# Итог трека foundation_20261207

**Цель:** основа проекта polis — монорепо `dmg-core`/`dmg-ui`, процесс и среда агентов из u7-school (копия с адаптацией), раскладка `conductor/` · `docs/` · `roadmap/`, родство с u7-school, кандидат «Труд». Итог трека — раздел «Итог» в конце; хвосты приёмки — [summary-tails.md](./summary-tails.md).

## Базовая линия (2026-12-07)

- `~/dev/kalki/polis` — git-репо без коммитов; кода, `package.json` и тестов нет.
- `bun run check` — нет (каркаса нет); `CI=true bun test` — **0 тестов**.
- Bun 1.4.4.

## Фаза 1 — Репозиторий и каркас `ba93e0d`

- Каркас `dmg-core init --profile monorepo` — состав по ФР-1.3; `check` зелёный: 28 pass (тесты каркаса).
- Манифест `PolisAppDef`: `label` и `description` вместо TODO (предупреждение MAN-01 `arch:check`).
- `dmg-ui` поставщиком; скрипты `dmg:sync`/`dmg:check`. Роли и скилы `dmg-ui` `sync` пока не берёт — отбор `names` из каркаса; состав — инвентарь фазы 2.
- Отклонение от таблицы «Модели и усилие»: фазу 1 сделал оркестратор сам, без Sonnet-автора — шаги механические, бриф дороже работы.

## Фаза 2 — Процесс и среда агентов

### Документы процесса — `conductor/`

- Перенесены и адаптированы по `inventory.md` (u7-school `fb93c73`): `index.md`, `workflow*.md`, `queue.md`, `tracks.md` (трек — `[~]`), `process/` (12 листов), `debt/` (README + три пустых реестра, «Последний выданный ID» — `<X>-DEBT-0`: строка без ID не проходит форму реестра), `research/index.md`, `archive/.gitkeep`.
- `scripts/arch-check.ts` — `DebtChecker` по `conductor/debt/` и `ArchApp.debt` (отступления от правил слоёв); проверка: маркер «Временное решение» в `platform/kernel` → ARC-12, код 1.
- Тактические решения: Б-14 и Б-19 каталога признаков не перенесены (старый UI школы), номера не переиспользуются; счёт пилотов `documentarian`, `dmg-security-auditor` в polis — заново; `workflow-release.md` — «сейчас» (push и тег с подтверждения) и список «по первой выкатке»; разделы школы (режим после релиза, волны ролей, история замеров) — сжаты до выводов.
- Ссылки на ещё не созданные файлы фазы (`docs/{product,tech-stack,decisions}.md`, `roadmap/discussion.md`, `.agents-core/`, `.pi/`, скрипты агентов) закрываются задачами 3–5; `kinship.md` и ссылки на него — фаза 3. Скилы в `.md` не ссылаются ссылкой (только именем) — `docs --check` следующей задачи иначе красный.
- `grep` по `conductor/architecture/`, `open-school`, `u7-scl`, `u7-bot`, `ui-spec`, `legacy-ui`, `migrator` в `conductor/` вне треков — пусто. `check` — 28 pass.

### Концепция и будущее — `docs/`, `roadmap/`, вход

- `docs/product.md` (кратко, ссылками на концепт), `docs/tech-stack.md` (версии на 2026-12-07), `docs/decisions.md` — `D-PL-1…9`: Р-1…Р-5 spec, схема ролей (инвентарь § 2), архив в git, две среды и пакеты по git-тегу (схемы u7-school как есть); `docs/architecture/layout.md` — ссылка из `conductor/index.md`. Ссылки `process/` на решения — с ID (`environments` → D-PL-8, `platform-edit` → D-PL-9, `agents` → D-PL-4, `workflow` → D-PL-7).
- `roadmap/discussion.md` — пустой реестр `DISC-PL` («Последний выданный ID» — `DISC-PL-0`); `docs/README.md`, уровень 7 → `roadmap/index.md` (текстом до фазы 3).
- `llms.txt`: `conductor/index.md`, `docs/README.md`, `roadmap/discussion.md` (до `roadmap/index.md` фазы 3).
- `.dmg/config.json` `docs`: `exempt` — `conductor/{archive,tracks}/`, исходники концепта `CONCEPT.md`, `DISCUSSION.md`, `VISION.md`; **`docs/model.md` — «концепт в работе»** (255 строк при бюджете 150). Остальной концепт проходит бюджеты.
- Правка концепта по ссылке, сломанной переносом каталога: `VISION.md:3` `../chronicle/README.md` (выход за корень) → путь текстом `~/dev/tools/chronicle`.
- `docs --check`: нарушений нет (56 документов); `check` — 28 pass.

### Инструкции агентов и скилы

- `AGENTS.md` — адаптация u7-school по инвентарю § 3: без шаблонных переменных и mentor-файлов; «Где искать» — пути polis; «Сервер и данные» → короткий раздел «Данные» (`APP_DATA_DIR`, без бэкапа и прода — с первыми живыми данными); блок `dmg-core` — от `sync`. Строка о родственном проекте — фаза 3 (`kinship.md`). Claude Code читает корневой `AGENTS.md` сам — `CLAUDE.md` не нужен.
- `.pi/skills/`: `conductor-*`, `architecture`, `questions` с SHA `fb93c73`; `.claude/skills` → `../.pi/skills`; `.dmg/config.json` `skills.dirs` — `.pi/skills` без `names`, `dmg:sync` кладёт `dmg-architecture` и `dmg-ui`. Роли (`roles` → `.agents-core/roles`) — следующая задача.
- Адаптация скилов: пути `conductor/process/`, `docs/`, `roadmap/` в корне; номера параграфов `agents.md` polis (эталон — § 7, остановка — § 6; § 9 школы нет — стратегические замечания по `questions.md`); без `migrator`, бота, `ui-spec`, `docs/ux.md`; ссылка скила на запись долга тестов u7-school (№ 15 реестра тестов школы) → «новая запись `T-DEBT-<n>` в `conductor/debt/tests.md`»; «Руководства по продукту» из `conductor-implement` § 5.0 и `conductor-review` убраны (их в polis нет).
- `conductor-setup` — тактическое решение: протокол оставлен шаблоном (настройка polis уже выполнена), вверху — примечание о раскладке polis; пути `conductor/product.md` и подобные в нём — то, что настройка создаёт в новом проекте.
- Проверка путей скилов (`grep` + `ls`): отсутствуют только `.agents-core/*`, `.pi/agents/` (задача «Роли и гейт») и пути-шаблоны `conductor-setup`/`newtrack`. `grep` критерия 4 по `AGENTS.md` и `.pi/skills` — пусто. `check` — 28 pass, `docs --check` — 0 нарушений (56).

### Роли и гейт агентов (TDD)

- Red: тесты `agents-sync`, `agent-gate`, `subagent-config`, `subagent-gate`, `pi-role` с SHA `fb93c73` — 5 файлов падают (модулей нет). Фикстуры школы заменены: пакеты `@u7-scl/*` → `@polis/*`, `course`/`stream`/`w3school`/`u7-bot` → `deal`/`market`/`web`/`cli` (алфавитный порядок пакетов сохранён — ожидания `planGate` не менялись), `migrator` → `documentarian` (`pi-role`) или проверка убрана (`subagent-gate`: остальные роли гейта проверены там же).
- Green: скрипты — копии с правкой путей `conductor/process/` и без `migrator` в `GATED_AGENTS`; `.agents-core/` — `README.md`, `common.md` («Правила проекта polis»: эталона нет до «Труда», D-41 школы — текстом правила без ID, без UI-оболочки бота, `MdText`, бэкапа и релиза-эталона), роли `documentarian` (D-61 → D-PL-9, п. 6 — ссылки polis), `dmg-security-auditor` (`MdText` → «без экранирования»; D-25/43/86/89 — помечены как решения пакета).
- `.dmg/config.json` `roles` — схема u7-school (D-PL-6): без `names`, цель `.agents-core/roles` `neutral` + `dmg-core-common.md`; `roles.refs` — нет. Каталог каркаса `.claude/agents/` (6 копий) удалён; `dmg:sync` + `agents:sync` дали 10 ролей (6 `dmg-core`, 2 `dmg-ui`, 2 проектные) в `.claude/agents/` и `.pi/agents/`.
- `.claude/settings.json` — хук `SubagentStop` с матчером `^(dmg-domain-author|dmg-api-author|dmg-ui-author)$` (тест сверяет его с `GATED_AGENTS`), `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`; `.pi/settings.json`, `.pi/subagent.json`, `.pi/extensions/{subagent,agent-env}` — как есть, `lint` зелёный.
- `package.json`: `check` полного состава ФР-3 (`dmg:check`, `agents:check`, `docs:check`, `lint`, `tslint`, `arch:check`, `bun test`), `test`, `*:w`, `agents:*`, `docs:check`, `tslint`; тактически добавлен `gen` (`dmg-core gen`) — на него ссылаются `common.md` и скил `conductor-implement`. `.gitignore` — `.cache/` (журналы `pi-role`), `*.tsbuildinfo`, `.env*`.
- Проверка: `grep` критерия 4 по новым файлам — пусто; все пути `.agents-core/…`, `.pi/agents/`, `scripts/*.ts` из `conductor/`, скилов и `AGENTS.md` теперь существуют. `check` — **107 pass** (было 28), `docs --check` — 0 нарушений (56).

### Ревью `documentarian` по diff фазы

- Тактическое решение: роль по тексту — аудит документов пакета `dmg-core`; в фазе 2 менялись документы проекта. Вызов дал роли охват проекта (`AGENTS.md`, `llms.txt`, `conductor/`, `docs/`, `roadmap/`, `.agents-core/` проектные роли, скилы) — п. 1, 3, 5, 6 против кода и путей polis.
- Пилот ролей: `documentarian` (Sonnet), 1 вызов — 7 мелких расхождений, больших и эскалаций нет; ложных срабатываний нет (все подтверждены по коду).
- Хвосты — [summary-tails.md](./summary-tails.md): все 7 исправлены (herald `q_vw28f30gfi`, A по таймауту), `recall` — не берём.
- `check` — 107 pass, `docs --check` — 0 нарушений (56).

### Контрольная точка фазы 2

- Область фазы (`ba93e0d..HEAD`), кодовые файлы без тестов: `scripts/arch-check.ts` (учёт долга фазы) — учёт долга вынесен в `scripts/arch-debt.ts` (`debtReport`, `DEBT_LAYOUT`), тест `scripts/arch-debt.test.ts`: репо без нарушений, маркер «Временное решение» в пакете — нарушение, в `scripts/` — нет. Ссылки `rules.md`, `debt/README.md` — на новый файл. `.pi/extensions/{subagent,agent-env}` — без тестов, как в u7-school: логика проекта в них — `scripts/subagent-{config,gate}.ts` с тестами.
- `CI=true bun test` — **110 pass** (было 107), `check` зелёный, `docs --check` — 0 (56), `agents:check`, `dmg:check` — без расхождений, CLI `whoami` → `{"kind":"guest"}`.


## Фаза 3 — Родство, «Труд», итог

### Родственные проекты (ФР-4)

- polis: лист `conductor/process/kinship.md` — происхождение (u7-school `fb93c73`), правило «важная правка процесса — сверить родственный» (что важное, как переносить: отдельный коммит в `main` другого репо без push, только документы), чеклист сверки (workflow, скилы, роли, гейт, нумерация), соответствие путей. Ссылки — `conductor/index.md`, `conductor/process/index.md`, `AGENTS.md` («Код и платформа»).
- u7-school `3443fa9` (`main`, без push): строки в `conductor/index.md` («Архитектура», путь текстом — ссылка вне репо сломала бы `docs:check`) и `AGENTS.md`; `conductor/architecture/numbering.md` — `-PL` в правиле суффиксов, серии polis (`D-PL`, `DISC-PL`, свой реестр долга) в общей таблице, «трёх репо» → «репо семьи». `docs:check` u7-school — 0 (145); код и `data/` не тронуты.
- Кандидат в `roadmap/discussion.md` (задача «Итог трека»): «Универсальный протокол поиска файлов» не определён в скилах `conductor-*` ни в polis, ни в u7-school; в polis закрыт таблицей в `conductor/index.md` — вход для «общего пакета процесса u7-school + polis».
- `check` — 110 pass, `docs --check` — 0 (57); `grep` критерия 4 — пусто вне `kinship.md` и треков (слово «open-school» в концепте `docs/` — понятие, не путь).

### Кандидат «Труд» (ФР-5)

- `roadmap/index.md` — принципы (порядок по горизонту, этап = трек с заготовкой, платформа — перед этапом), этап 1 «Труд»; порядок остальных движков **не задан** — только группы по горизонту из `docs/engines/README.md`: решается после стабилизации концепта и итогов «Труда». Таблица «что нужно от `dmg-core`/`dmg-ui`» — пустая, её заполняет spec этапа.
- `roadmap/labor.md` — вход (движок, горизонт «сейчас», Т1–Т4, прозрачность, chronicle v1) и 5 вопросов spec: границы модуля, имя, тонкий клиент, хранение сырья и **переход с v1** — добавлен сверх ФР-5: v1 в работе у агентов обоих проектов; концепт (разбор на сервере) и v1 (выжимка на клиенте) расходятся — отмечено в вопросе 3.
- `[?]` в `conductor/tracks.md`; ссылки — `llms.txt`, `conductor/index.md`, `AGENTS.md` («что планируется»), `docs/README.md` (уровень 7 — ссылкой, статус «заготовка»), `docs/engines/README.md` (`roadmap.md` → ссылка на `roadmap/index.md`; ссылка, сломанная раскладкой, — правка концепта по ФР-1 п. 1 допустима).
- `check` — 110 pass, `docs --check` — 0 (59).

### Свежий читатель (критерий 3 spec)

- Субагент `general-purpose` (Sonnet), без контекста трека, запрет читать u7-school, `conductor/tracks/`, `conductor/archive/`: от `AGENTS.md` → `llms.txt` нашёл **все 7** (ведение трека, гейт, коммит, решения и `docs show`, долг, будущее и следующий трек, родство) — «легко». Критерий 3 — выполнен.
- Находки (8) → правки навигации:
  - ссылка на `inventory.md` трека пережила бы архив (`workflow.md`, «Архивация») — в `kinship.md` и `docs/decisions.md` → `git show 3a30425:…/inventory.md`;
  - корневой `DISCUSSION.md` (журнал концепта) путается с `roadmap/discussion.md` — оговорка в шапке `roadmap/discussion.md` (в `llms.txt` не влезла: DOC-02, предел подписи 120);
  - `AGENTS.md`: момент итога сессии в pi (`/finish` → `/new`, `/resume`, `/fork` или выход — как в глобальной инструкции);
  - `numbering.md`: лист нумерации u7-school — точный путь через `kinship.md` § 3 (прямой путь `conductor/architecture/` вне `kinship.md` нарушил бы критерий 4);
  - `workflow.md`: «Автопилот» — где лежит (`~/.pi/agent/AGENTS.md`, в репо нет).
  - Без правки: старт трека описан в `queue.md` и шапке `tracks.md`, папка активного трека — в таблице `conductor/index.md` (достаточно); пути пакетов `~/dev/tools/dmg/*` и `agents.md` § 6 — проверены, верны.
- `check` — 110 pass, `docs --check` — 0 (59).

### Финальный гейт и критерии приёмки

- `bun install` — без изменений; `bun run check` — зелёный; `CI=true bun test` — **110 pass, 0 fail** (базовая линия — 0 тестов, кода не было).
- Критерии spec § 5:
  1. Git-репо, `check` зелёный, `APP_DATA_DIR=data bun runners/cli/src/main.ts whoami` → `{"kind":"guest"}` — **да**.
  2. `docs --check` от `llms.txt` — 0 нарушений (59); концепт `docs/` проходит бюджеты, кроме `docs/model.md` (255 строк) — в `exempt` с причиной «концепт в работе», как допускает критерий — **да**.
  3. Свежий читатель нашёл 7/7 по `AGENTS.md` → `llms.txt` без u7-school (задача выше) — **да**.
  4. `conductor-newtrack` ищет термины через «Универсальный протокол поиска файлов» — в polis закрыт таблицей `conductor/index.md` (product → `docs/product.md`, tech-stack → `docs/tech-stack.md`, workflow → `conductor/workflow.md`; все три есть). `grep` по `conductor/architecture/`, `open-school`, `u7-scl` в `AGENTS.md`, `conductor/`, `.pi/`, `.agents-core/`, `scripts/`, `llms.txt`, `roadmap/` — пусто вне `kinship.md` и треков; в концепте `docs/` «open-school» — имя проекта-пилота, не путь — **да**.
  5. Хук `SubagentStop` в `.claude/settings.json` (матчер авторов, сверен тестом с `GATED_AGENTS`); команда хука вручную — `agent-gate: пропуск — нет изменений`, код 0. Живой вызов субагента-автора в треке не делался — доменного кода нет; первая живая проверка — первый срез «Труда» — **да, по конфигу, тесту и ручному запуску**.
  6. polis — `kinship.md` + ссылки; u7-school `3443fa9` — `conductor/index.md`, `AGENTS.md`, `numbering.md` — **да**.
  7. `roadmap/labor.md` и `[?]` в `tracks.md` — **да**; заготовка даёт `newtrack` вход и вопросы spec.

## Итог

**Сделано:** 3 фазы, 17 задач. Репо `~/dev/kalki/polis` — каркас `dmg-core` `0.14.0` (monorepo) + `dmg-ui` `0.20.0`; процесс u7-school `fb93c73` перенесён с адаптацией (`conductor/`, `process/`, скилы, роли, гейт `SubagentStop`); концепция — `docs/` с решениями `D-PL-1…9`; будущее — `roadmap/` (этапы, заготовка «Труд», `DISC-PL-1`); родство — `kinship.md` и встречный коммит u7-school `3443fa9`. Тесты: 0 → **110 pass**; `docs --check` — 0 (59).

**Отклонения от плана:** фазу 1 вёл оркестратор без Sonnet-автора (шаги механические); в фазе 2 добавлены `scripts/arch-debt.ts` с тестом (контрольная точка: код без тестов) и скрипт `gen`; в `labor.md` — пятый вопрос spec «переход с chronicle v1» сверх ФР-5; архив трека сделан после контрольной точки фазы 3 (план удаляется архивом).

**Ограничения:** доменного кода нет — эталона проекта нет (D-PL-4: им станет «Труд»); хук `SubagentStop` проверен конфигом, тестом и ручным запуском, не живым автором; `docs/model.md` — в `exempt` («концепт в работе»); роли `dmg-ui` — без `roles.refs` до первого трека UI.

**Решения без ответа (Автопилот, п. 8):** стратегических решений по таймауту в треке **нет**. По таймауту закрыт один вопрос хвостов (не стратегический): herald `q_vw28f30gfi` — ревью `documentarian` фазы 2: что делать с 7 замечаниями → выбран рекомендованный A «исправить все 7» (мелкие правки документов) → переиграть: откатить отдельные пункты по таблице [summary-tails.md](./summary-tails.md), фаза 2.

**За Нурболатом:**
- u7-school `3443fa9` (`main`, документы: `AGENTS.md`, `conductor/index.md`, `conductor/architecture/numbering.md`) — **не запушен**: посмотреть и запушить вместе с ручной проверкой в `main` u7-school.
- polis — удалённого репо нет: создать (GitHub) и запушить.
- Кандидат «Труд» (`[?]` в `tracks.md`, `roadmap/labor.md`) — создать трек (`/conductor:newtrack`) или отказаться; очередь `queue.md` — разрешение «нет».
- `DISC-PL-1` — общий пакет процесса: решить после «Труда».

**Архивация** (после контрольной точки фазы 3 `cc1c296`): остались `spec.md`, `summary.md`, `summary-tails.md`; инвентарь — в git (`3a30425`), ссылки на него — через `git show`. Ловушки: DOC-07 `docs --check` проверяет ID и в `exempt` (архив) — чужой ID (номер долга школы) переписан без токена ID; DOC-05 — `exempt` на пустой `conductor/tracks/` → `conductor/tracks/.gitkeep`.
