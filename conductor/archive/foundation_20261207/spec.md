# Spec: Основа проекта polis — монорепо, процесс, среда агентов

**Трек:** `foundation_20261207` · **Тип:** chore (инфраструктура) · **Создан:** 2026-12-07

## 1. Обзор

polis — новый проект на `dmg-core` и `dmg-ui` (концепт — [docs/README.md](../../../docs/README.md)). Нужна основа, с которой можно сразу начинать треки модулей, первым — «Труд» ([docs/engines/labor.md](../../../docs/engines/labor.md)):

- монорепо по каркасу `dmg-core init --profile monorepo` с зелёным `bun run check`;
- процесс разработки и среда агентов — **копией с адаптацией из u7-school** (`~/dev/kalki/u7-school`), без повторного описания с нуля;
- раскладка документации по целевой схеме u7-school (Р-1 заготовки `u7-school/conductor/roadmap/docs-layout.md`) сразу;
- взаимные пометки «родственный проект» в обоих репо;
- кандидат трека «Труд».

## 2. Решения Нурболата (2026-12-07, терминал)

| # | Решение |
|---|---|
| Р-1 | Процесс из u7-school — **копия с адаптацией**. В обоих репо — след: проекты родственные; важное в процессе пересматривается или дополняется в одном — проверить, не нужно ли то же в другом |
| Р-2 | Проект — сразу в `~/dev/kalki/polis` (каталог `~/dev/tools/chronicle-v2` перенесён при подготовке трека), scope пакетов — `@polis` |
| Р-3 | Документация — целевая схема сразу: `conductor/` — процесс (как делать), `docs/` — концепция (как устроено и почему), `roadmap/` в корне — будущее; инструкции агентов — `AGENTS.md`, `.agents-core/`, скилы; вход — `llms.txt` |
| Р-4 | «Труд» в этом треке — только кандидат (заготовка + `[?]` в `tracks.md`); модуль не создаётся — его границы решает трек «Труд» |
| Р-5 | Основа концепта заложена в сессии агента **concept-modeling** — временная пометка в `docs/README.md` (удалить, когда концепт стабилизируется) |

## 3. Функциональные требования

### ФР-1. Репозиторий и каркас

1. Первый коммит — концепт как есть (`CONCEPT.md`, `DISCUSSION.md`, `VISION.md`, `docs/`) и этот трек; концепт в треке не правится (Нурболат его дочитывает), кроме ссылок, которые ломает раскладка.
2. `package.json` корня — `@polis/polis` (имя приложения — `polis`, `PolisAppDef`); `dmg-core` `#v0.14.0` и `dmg-ui` `#v0.20.0` по git-тегу (`git+ssh://git@github.com/recode-ak/<пакет>.git#vX.Y.Z`, как D-61 u7-school).
3. `bunx dmg-core init --profile monorepo`: `platform/kernel`, `platform/domain`, `runners/assembly`, `runners/cli`, `.dmg/config.json`, `scripts/arch-check.ts`, `scripts/polis.graph.ts`, `biome.json`, `tsconfig.json`, `.gitignore`.
4. `dmg-ui` — поставщик (`providers` в `.dmg/config.json`); слоёв фронта и каналов пока нет (появятся с первым треком UI).
5. Раннер CLI работает: `APP_DATA_DIR=data bun runners/cli/src/main.ts whoami`.

### ФР-2. Процесс (копия с адаптацией)

Перечень переносимого — задача трека (инвентарь), стартовый состав:

| u7-school | polis | Адаптация |
|---|---|---|
| `AGENTS.md` | `AGENTS.md` (+ как он попадает в Claude Code — проверить в u7-school и повторить) | без контента курса, mentor-файлов, бота; раздел «Сервер и данные» — заглушка до первых живых данных |
| `llms.txt` | `llms.txt` | вход: `docs/`, `conductor/`, `roadmap/` |
| `conductor/index.md`, `workflow.md`, `workflow-commands.md`, `queue.md`, `tracks.md` | `conductor/` | пути новой раскладки; без тестовых миров и бота |
| `conductor/workflow-release.md`, `release-check.md` | `conductor/workflow-release.md` | выкатки пока нет: push — с подтверждения, релиз — тег; остальное — по первой выкатке |
| `conductor/architecture/{agents,phase-modes,environments,token-economy,agent-roles,questions,deepseek,numbering,naming,rules,platform-edit}.md` | `conductor/process/` | пути, имена пакетов `@polis/*`; без истории пилотов u7-school |
| `conductor/debt/`, `research/`, `archive/` | `conductor/debt/`, `research/`, `archive/` | пустые реестры с шапками; `DebtChecker` в `arch-check.ts` |
| `conductor/roadmap/discussion.md` | `roadmap/discussion.md` | пустой с шапкой |
| `conductor/product.md`, `tech-stack.md`, `architecture/decisions.md`, `architecture/layout.md` | `docs/product.md` (кратко, ссылкой на концепт), `docs/tech-stack.md`, `docs/decisions.md`, `docs/architecture/layout.md` | свои: решения трека — первые `D-PL-<n>` |
| `.pi/skills/{conductor-*,architecture,questions}` | `.pi/skills/`, `.claude/skills` → симлинк на `.pi/skills` | пути новой раскладки (`conductor/process/…`, `docs/decisions.md`); без бота, `ui-spec.md`, тестовых миров |
| `.agents-core/` (`common.md`, `README.md`, проектные роли `documentarian`, `dmg-security-auditor`) | `.agents-core/` | роли пакетов — `dmg:sync`; `migrator` не переносится (нет данных) |
| `scripts/{agents-sync,agent-gate,subagent-config,subagent-gate,pi-role}.ts` + тесты | `scripts/` | пути, пакеты polis |
| `.claude/settings.json` (хук `SubagentStop`), `.pi/{settings,subagent}.json`, `.pi/extensions/{subagent,agent-env}` | то же | роли-авторы без `dmg-ui-author`, пока нет фронта — или оставить, решает инвентарь |

Не переносится: контент курса, гайды уроков, тестовые миры, бот, `legacy-ui`, бэкап и деплой (`backup.sh`, `deploy.sh`, `pm2`), скрипты данных школы.

### ФР-3. Гейт

`bun run check` = `dmg:check` → `agents:check` → `docs:check` → `lint` → `tslint` → `arch:check` → `bun test`; плюс `*:w` по пакету, как в u7-school. Всё зелёное.

### ФР-4. Родственные проекты

1. polis: лист `conductor/process/kinship.md` — откуда взят процесс (u7-school, SHA на момент копии), правило «важная правка процесса — проверить родственный проект» и чеклист: что сверять (workflow, скилы conductor, роли, гейт, нумерация). Ссылка — из `conductor/index.md` и `AGENTS.md`.
2. u7-school: строка в `conductor/index.md` и `AGENTS.md` — то же правило со ссылкой на `~/dev/kalki/polis`; серия `-PL` — в `conductor/architecture/numbering.md` u7-school и копии в polis.
3. Правка u7-school — только документы, отдельный коммит в `main` u7-school без push (в `main` идут ручная проверка и выкатка меню — не мешать: не трогать код и `data/`).

### ФР-5. Кандидат «Труд»

`roadmap/labor.md` — заготовка трека: вход ([labor.md](../../../docs/engines/labor.md), вопросы Т1–Т4 [questions.md](../../../docs/questions.md), горизонт «сейчас», наследие chronicle v1 — `~/dev/tools/chronicle`), что решить в spec (границы модуля, имя, тонкий клиент, хранение сырья); `[?]` в `conductor/tracks.md`; `roadmap/index.md` — этапы, «Труд» первым.

## 4. Нефункциональные требования

- Минимум зависимостей: только то, что даёт каркас `dmg-core`, плюс `dmg-ui`; новая — после обсуждения.
- Строгий TS (`tsconfig` каркаса), Bun.
- Машина 8 ГБ: тяжёлые прогоны не параллелить (`environments.md` u7-school).

## 5. Критерии приёмки

1. `~/dev/kalki/polis` — git-репо; `bun install && bun run check` зелёный; `whoami` раннера CLI отвечает.
2. `bunx dmg-core docs --check` зелёный от `llms.txt` (концепт, если не проходит бюджеты, — в `docs.exempt` с причиной «концепт в работе»).
3. Свежий агент по `AGENTS.md` → `llms.txt` находит: как вести трек, гейт, коммит, где решения, где долг, где будущее — без чтения u7-school.
4. Скилы conductor работают в polis: `conductor-newtrack` находит product, tech-stack, workflow; ни одной ссылки на несуществующий путь (`grep` по `conductor/architecture/`, `open-school`, `u7-scl` — пусто вне `kinship.md` и архива).
5. Субагент-автор в Claude Code запускает гейт хуком `SubagentStop`.
6. В обоих репо есть след «родственный проект» (ФР-4).
7. `roadmap/labor.md` и `[?]` в `tracks.md` есть; `/conductor:newtrack` по ним можно начать.

## 6. За рамками

- Модуль «Труд» и любые доменные модули; каналы и UI.
- Удалённый репозиторий (GitHub) и push — действие Нурболата.
- Общий пакет процесса для u7-school и polis — кандидат в `roadmap/discussion.md` после трека.
- Правка концепта (`CONCEPT.md`, `DISCUSSION.md`, `docs/`) по существу.
