# Итог трека foundation_20261207

> Черновик: заполняется по ходу трека, итог — в последней задаче.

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
- Адаптация скилов: пути `conductor/process/`, `docs/`, `roadmap/` в корне; номера параграфов `agents.md` polis (эталон — § 7, остановка — § 6; § 9 школы нет — стратегические замечания по `questions.md`); без `migrator`, бота, `ui-spec`, `docs/ux.md`; `T-DEBT-15` → новая запись в `conductor/debt/tests.md`; «Руководства по продукту» из `conductor-implement` § 5.0 и `conductor-review` убраны (их в polis нет).
- `conductor-setup` — тактическое решение: протокол оставлен шаблоном (настройка polis уже выполнена), вверху — примечание о раскладке polis; пути `conductor/product.md` и подобные в нём — то, что настройка создаёт в новом проекте.
- Проверка путей скилов (`grep` + `ls`): отсутствуют только `.agents-core/*`, `.pi/agents/` (задача «Роли и гейт») и пути-шаблоны `conductor-setup`/`newtrack`. `grep` критерия 4 по `AGENTS.md` и `.pi/skills` — пусто. `check` — 28 pass, `docs --check` — 0 нарушений (56).
