# Инвентарь переноса процесса u7-school → polis

**Источник:** `~/dev/kalki/u7-school`, `main` на **`fb93c73`** (2026-12-07, `docs(roadmap): Генерация документации из графа — в этап 4…`). Копия берётся с этого SHA; он же — в `conductor/process/kinship.md` (фаза 3).

**Принцип отбора:** «как делать» без школы — переносится с адаптацией; история u7-school (пилоты, волны, замеры, архив), контент курса, бот, данные и прод — нет. Ссылка на несуществующий в polis путь недопустима (критерий 4 spec); на u7-school — только текстом с путём `~/dev/kalki/u7-school/…`, и только в `kinship.md` и там, где это происхождение знания.

## 1. Как `AGENTS.md` попадает в Claude Code

В u7-school `CLAUDE.md` нет ни в корне, ни выше по дереву (`~/dev/kalki`, `~/dev`). Claude Code читает корневой `AGENTS.md` проекта сам: в этой сессии `~/dev/kalki/polis/AGENTS.md` пришёл в контекст как «project instructions» без `CLAUDE.md`. Глобальное — `~/.claude/CLAUDE.md` → `@~/.pi/agent/AGENTS.md` (не проект). **Повторять нечего:** в polis — только корневой `AGENTS.md`; pi читает его же.

## 2. `.dmg/config.json` — роли и скилы пакетов

Каркас дал отбор `names` (6 ролей `dmg-core`, скил `dmg-architecture`) и цель `.claude/agents` формата `claude` — роли и скил `dmg-ui` не берутся. **Решение — схема u7-school:**

- `skills`: без `names`, `dirs: [".pi/skills"]` (`.claude/skills` → симлинк `../.pi/skills`); `dmg:sync` кладёт `dmg-architecture` и `dmg-ui`.
- `roles`: без `names`, цель `{ dir: ".agents-core/roles", format: "neutral", common: ".agents-core/dmg-core-common.md" }`; `.claude/agents/` и `.pi/agents/` собирает `agents:sync`.
- Роли `dmg-ui` (`dmg-ui-author`, `dmg-ux`) **берём**: стоят ноль, готовы к первому треку UI, схема одна с u7-school (сверка по `kinship.md` проще). `roles.refs` — нет (в u7-school ведут на `frontend.md`, `docs/ux.md` — в polis их пока нет); появятся с первым треком UI.
- Каталоги каркаса `.claude/agents/` (6 копий `dmg-core`) и `.claude/skills/dmg-architecture/` — удалить, их заменяют копии `agents:sync` и симлинк.

## 3. Перенос по файлам

Обозначения: **К** — копия как есть; **А** — адаптация; **С** — своё по образцу; **—** — не переносится.

### Корень

| u7-school | polis | | Адаптация / почему нет |
|---|---|---|---|
| `AGENTS.md` | `AGENTS.md` | А | Убрать: шаблонные переменные контента, mentor-файлы, «Сервер и данные» → заглушка (данных нет; `data/` — `APP_DATA_DIR`, git не хранит; раздел — с первыми живыми данными). «Где искать» — пути polis (`docs/`, `conductor/process/`, `roadmap/`, `docs/decisions.md`); строка «родственный проект» → `kinship.md` (фаза 3). Блок `dmg-core` — от `sync` |
| `llms.txt` | `llms.txt` | С | Вход: `conductor/index.md`, `docs/README.md`, `roadmap/` (до `roadmap/index.md` фазы 3 — ссылка на `roadmap/discussion.md`) |
| `.gitignore` | `.gitignore` | А | Добавить `.cache` (журналы `pi-role`), `*.tsbuildinfo`, `.env*`, `/.dmg/graph.json` уже есть |
| `bunfig.toml` | — | — | preload тихого логгера и игнор `data/**` — нужны с первым модулем, не сейчас |
| `.biomeignore` | — | — | только `authoring/w3school` школы |
| `README.md`, `CHANGELOG.md`, `pm2.config.cjs`, `backup.contract`, `.env.development`, `.npmrc` | — | — | прод, релизы и данные школы; `CHANGELOG.md` — с первым релизом |

### `conductor/` (процесс)

| u7-school | polis | | Адаптация / почему нет |
|---|---|---|---|
| `index.md` | `conductor/index.md` | А | Разделы: процесс (`workflow*`, `queue`, `tracks`), `process/` (оглавление листов), `debt/`, `research/`, `archive/`; «Определение» — ссылками на `docs/product.md`, `docs/tech-stack.md`; без гайдов курса и UI бота; ссылка на `kinship.md` (фаза 3) |
| `workflow.md` | `conductor/workflow.md` | А | Пути `process/…`, `docs/decisions.md`, `roadmap/discussion.md`, `DISC-PL-<n>`; ручная проверка — без бота и тестовых миров (до первого канала — `check`, `docs --check`, раннер CLI); «Документы трека» — без `ui-spec.md`; гейт — без генератора e2e |
| `workflow-commands.md` | `conductor/workflow-commands.md` | А | Команды по `package.json` polis (`graph` — есть; без `gen:e2e`, `dev:fixtures`); пакеты workspace — `platform/<p>`, `backend/<m>`, `runners/<r>` |
| `workflow-release.md`, `release-check.md` | `conductor/workflow-release.md` | А | Сокращённо: push — с подтверждения Нурболата, релиз — тег и `CHANGELOG.md` с первого релиза; выкатки, аварий прода и `release-check.md` нет — «по первой выкатке». `release-check.md` отдельно не переносится |
| `queue.md` | `conductor/queue.md` | А | Шапка и «Правила»; разрешение «нет»; очередь пуста (кандидат «Труд» — фаза 3) |
| `tracks.md` | `conductor/tracks.md` | С | Шапка и строка `foundation_20261207` `[~]` |
| `product.md`, `product-guidelines.md` | `docs/product.md` | С | Кратко, ссылкой на концепт (`VISION.md`, `docs/README.md`); guidelines — школьные (тексты бота, контент курса) — нет |
| `tech-stack.md` | `docs/tech-stack.md` | С | Bun, TS strict, `dmg-core` `v0.14.0`, `dmg-ui` `v0.20.0`, biome, valibot — с датой |
| `roadmap.md`, `roadmap/*` | — | — | будущее школы; `roadmap/index.md` polis — фаза 3 |
| `roadmap/discussion.md` | `roadmap/discussion.md` | С | Пустой с шапкой и форматом `DISC-PL-<n>` |
| `roadmap/docs-layout.md` | — | — | применён этим треком (Р-3 spec): раскладка сразу целевая |
| `debt/README.md` | `conductor/debt/README.md` | А | Правила и форматы `C-DEBT`/`T-DEBT`/`D-DEBT` без записей; каталог признаков `Б-1…Б-20` (§ 3.1) — **К** (общий, про тесты на `dmg-core`) |
| `debt/{code,tests,product}.md` | `conductor/debt/{code,tests,product}.md` | С | Пустые реестры с шапкой; `DebtChecker` (ARC-12) — в `scripts/arch-check.ts` (раскладка `code` по путям polis: `{platform,backend,runners}/*/src/**/*.ts`, `scripts/**/*.ts` без тестов) |
| `research/index.md` | `conductor/research/index.md` | А | «Правила» — **К**, «Отчёты» — пусто. Отчёты u7-school (`agent-roles-pilot`, `deepseek-ab`) — нет: история |
| `archive/` | `conductor/archive/` | С | Пустой (`.gitkeep`); в u7-school архив в `.gitignore` — в polis **не** игнорировать (архив — история проекта в git; решение `D-PL`) |
| `guides/*` | — | — | контент курса, учебный проект, UI бота, тестовые миры |
| `tracks/*`, `archive/*` | — | — | треки школы |

### `conductor/architecture/` → `conductor/process/`, `docs/`

| u7-school | polis | | Адаптация / почему нет |
|---|---|---|---|
| `index.md` | `conductor/process/index.md` | С | Оглавление листов процесса |
| `agents.md` | `conductor/process/agents.md` | А | Без § 9 «Режим после релиза» и § 9.1 (вводные перехода на `dmg-ui`) — история школы; эталон (§ 6) — «нет, первый модуль станет эталоном»; роли — без `migrator`; среды — ссылкой на `environments.md` |
| `phase-modes.md` | `conductor/process/phase-modes.md` | К/А | Ссылки |
| `environments.md` | `conductor/process/environments.md` | А | Ссылки на D-24 → `D-PL` (или текстом «решение u7-school D-24»); память 8 ГБ — **К** |
| `token-economy.md` | `conductor/process/token-economy.md` | А | § 3 «Что показали замеры» — сжать до выводов без истории треков |
| `agent-roles.md` | `conductor/process/agent-roles.md` | А | Без волн, очереди внедрения (§ 4.2) и истории пилотов; остаются ключевые правила, что проект даёт роли, критерии годности, кто внедряет |
| `questions.md` | `conductor/process/questions.md` | К/А | Образец (§ 4) — школьный, заменить нейтральным или сократить |
| `deepseek.md` | `conductor/process/deepseek.md` | А | Ключевые правила, кому что, промпт, запуск и учёт; разбор § 4.1 (`tst-cleanup`) — нет; основание A/B — текстом со ссылкой на u7-school |
| `numbering.md` | `conductor/process/numbering.md` | С | Серии polis: `D-PL-<n>`, `C-DEBT`/`T-DEBT`/`D-DEBT`, `DISC-PL-<n>`; таблица всех серий — ссылкой на u7-school (одна на семью репо) |
| `naming.md` | `conductor/process/naming.md` | А | `gen` по `.dmg/config.json` polis; разделы «Фронт» и «Новый прикладной пакет» — без слоёв фронта (их нет), по образцу пакета |
| `rules.md` | `conductor/process/rules.md` | А | «Привязка правил к пакетам» — пакеты polis (`kernel`, `domain`, `assembly`, `cli`); без `D-OS-*` |
| `platform-edit.md` | `conductor/process/platform-edit.md` | А | «из polis»; D-61 → `D-PL` (тег по git, наследовано от u7-school) |
| `decisions.md` | `docs/decisions.md` | С | Свой реестр: решения трека — `D-PL-1…` (Р-1…Р-5 spec, схема ролей § 2 инвентаря, архив в git) |
| `layout.md` | `docs/architecture/layout.md` | С | Пакеты polis по осям; состояние — «модулей нет» |
| `team-roles.md`, `feature-modeling.md`, `feature-model.md` | — | — | черновики, уходят в `dmg-core/docs/` (их статус); polis возьмёт из пакета |
| `docs-strategy.md`, `vision.md`, `system-landscape.md` | — | — | видение и стратегия школы; концепт polis — свой (`VISION.md`, `docs/`) |
| `extract.md` | — | — | выноса нет; появится с первым выносом |
| `frontend.md`, `ui-manifests.md`, `ui/*` | — | — | фронта и UI нет; `frontend.md` — с первым треком UI (тогда же `roles.refs`) |

### `.agents-core/`

| u7-school | polis | | Адаптация / почему нет |
|---|---|---|---|
| `README.md` | `.agents-core/README.md` | А | Проектные роли — `documentarian`, `dmg-security-auditor`; без `migrator` и «пилот волны 4» |
| `common.md` | `.agents-core/common.md` | А | «Правила проекта polis»; пути `conductor/process/…`; эталон — нет; запрет `data/` — **К**; без `u7-school-v0.2.6`, `T-DEBT-15`, D-41 → ссылка на решение пакета или убрать |
| `dmg-core-common.md`, `roles/dmg-*` (кроме `security-auditor`) | — | — | кладёт `dmg:sync` |
| `roles/documentarian.md` | `.agents-core/roles/documentarian.md` | А | Пути |
| `roles/dmg-security-auditor.md` | `.agents-core/roles/dmg-security-auditor.md` | А | Пути, без бота и Telegram-специфики |
| `roles/migrator.md` | — | — | данных нет (spec) |

### `.pi/`, `.claude/`

| u7-school | polis | | Адаптация / почему нет |
|---|---|---|---|
| `.pi/skills/conductor-{setup,newtrack,implement,review,revert,status,docs}` | `.pi/skills/` | А | Пути: `conductor/architecture/*` → `conductor/process/*`, `decisions.md` → `docs/decisions.md`, `product.md`/`tech-stack.md` → `docs/`, `roadmap/` в корне; без `ui-spec.md`, тестовых миров, бота. `conductor-setup/templates/` — **К** |
| `.pi/skills/architecture` | `.pi/skills/architecture` | А | Без строки «UI (старый)» (`legacy-ui`); режим UI — через скил `dmg-ui` пакета до своего `frontend.md` |
| `.pi/skills/questions` | `.pi/skills/questions` | А | Путь `conductor/process/questions.md` |
| `.pi/skills/{dmg-architecture,dmg-ui}` | — | — | кладёт `dmg:sync` |
| `.pi/agents/*`, `.claude/agents/*` | — | — | собирает `agents:sync` |
| `.pi/settings.json`, `.pi/subagent.json` | то же | К | Модели DeepSeek — как в u7-school |
| `.pi/extensions/{subagent,agent-env}` | то же | К | Импорт `../../../scripts/subagent-{config,gate}.ts` — пути совпадают |
| `.pi/task--step-body-in-learning.md` | — | — | черновик задачи школы |
| `.claude/settings.json` | `.claude/settings.json` | А | `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` — **К**; хук `SubagentStop` — матчер `^(dmg-domain-author\|dmg-api-author\|dmg-ui-author)$` (без `migrator`) |
| `.claude/skills` → `../.pi/skills` | то же | К | Симлинк |

### `scripts/`

| u7-school | polis | | Адаптация / почему нет |
|---|---|---|---|
| `agents-sync.ts` + тест | то же | К | Общие: `dmg-core/cli` (`Role`, `Marker`, `AgentEnv` — есть в `v0.14.0`) |
| `agent-gate.ts` + тест | то же | А | Пакеты — из `workspaces` корня (общее); ссылка на `environments.md` → `conductor/process/` |
| `subagent-config.ts` + тест | то же | К | |
| `subagent-gate.ts` + тест | то же | А | Список авторов без `migrator` |
| `pi-role.ts` + тест | то же | А | Комментарий «роль — из u7-school» → polis; ссылка на `deepseek.md` → `conductor/process/` |
| `arch-check.ts` | своё (каркас) | А | + `DebtChecker` (см. `debt/`) |
| `arch-check.test.ts`, `domain-arch*`, `*-scanner*`, `graph-diff*`, `ui-file-names*`, `lint-rules*`, `line-scanner.ts`, `open-school.graph*` | — | — | проверки UI, бота, графа школы; общие — вошли в `dmg-core` (`ArchChecker`) |
| `backup*.sh`, `deploy.sh`, `release.sh`, `pm2-config*`, `call-uc.ts`, `data-audit.ts`, `distribute-*`, `list-lessons.ts`, `update-stream-snapshot*`, `oplog*`, `bot-only-commands*`, `_app.ts`, `_course-client.ts`, `course-client*`, `gen-e2e.e2e.ts`, `test-preload.ts` | — | — | данные, прод, курс и бот школы; `release.sh` — с первым релизом |

### `package.json` — скрипты (ФР-3)

`check` = `dmg:check && agents:check && docs:check && lint && tslint && arch:check && bun test`; плюс `test:w`, `lint:w`, `tslint:w`, `check:w` (как u7-school), `agents:sync`, `agents:check`, `docs:check`, `tslint`, `test`. Без `gen:e2e`, бота, данных, прода.

## 4. Ловушки для следующих задач

- **Одним коммитом** с переносом скилов — `conductor/index.md`: скилы ищут файлы через его «Универсальный протокол поиска» (заготовка `docs-layout` u7-school, § 3).
- **Проверка путей** (критерий 4): `grep -rnE 'conductor/architecture/|open-school|u7-scl|u7-bot|ui-spec|legacy-ui|migrator'` по `AGENTS.md`, `conductor/`, `docs/`, `.pi/`, `.agents-core/`, `scripts/` — пусто вне `kinship.md` и `conductor/tracks/`; ссылки `.md` ловит `docs --check`, ссылки в скилах и `.ts` — только `grep`.
- **`docs --check`** не видит путей в коде и скилах; концепт `docs/` может не пройти бюджеты — `exempt` с причиной «концепт в работе» и запись в `summary.md`.
- `.pi/extensions` — не в `tsconfig.include` (как в u7-school), но в `biome` `**` — проверить `lint` после копии.
- Тесты `agents-sync`/`agent-gate` могут ссылаться на имена ролей и пакетов школы в фикстурах — red-шаг это покажет.
