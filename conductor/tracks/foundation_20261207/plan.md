# План: Основа проекта polis

Spec — [spec.md](./spec.md). Процесс трека — `conductor/workflow.md` **u7-school** (`~/dev/kalki/u7-school`), пока в polis его нет; с фазы 2 — свой. Автопилот — глобальная инструкция агента. Доменного кода нет — `dmg-tech-lead` не нужен, ведёт оркестратор.

## Модели и усилие

| Фаза | Режим | Бриф | Тесты | Реализация | Ревью |
|---|---|---|---|---|---|
| 1. Каркас | По образцу — каркас целиком задан `init` | — | — | Sonnet | — |
| 2. Процесс и среда агентов | Стандарт — адаптация требует суждения (что общее, что школьное) | инвентарь — Opus | перенос тестов скриптов — Sonnet | разрезы и адаптация — Opus; механика копий — Sonnet | `documentarian` по diff |
| 3. Родство, «Труд», итог | По образцу | — | — | Sonnet | свежий читатель (критерий 3 spec) |

## Фаза 1: Репозиторий и каркас [checkpoint: ba93e0d]

- [x] Task: Базовая линия `1780218`
    - [x] `git status` в `~/dev/kalki/polis`, коммитов нет; кода и тестов нет — базовая линия «0 тестов», запись в `summary.md`
    - [x] Первый коммит: концепт как есть и `conductor/` с треком — `docs: Концепт polis и трек основы`
- [x] Task: Каркас `dmg-core` `92a84d0`
    - [x] `package.json` `{ "name": "@polis/polis" }`; `bun add -d dmg-core@git+ssh://git@github.com/recode-ak/dmg-core.git#v0.14.0`
    - [x] `bunx dmg-core init --profile monorepo --dry-run` → разбор плана → `init`
    - [x] `bun install && bun run check` — зелёный; `APP_DATA_DIR=data bun runners/cli/src/main.ts whoami` отвечает
    - [x] Коммит `chore: Каркас монорепо dmg-core (init --profile monorepo)`
- [x] Task: `dmg-ui` поставщиком `e34d7ab`
    - [x] `dmg-ui#v0.20.0` (peer `dmg-core ^0.14.0`), `providers: ["dmg-ui"]` в `.dmg/config.json`, `bun run dmg:sync`
    - [x] `check` зелёный; коммит
- [x] Task: Conductor - User Manual Verification 'Каркас' `ba93e0d` (Protocol in workflow.md)

## Фаза 2: Процесс и среда агентов [checkpoint: 3da77c2]

- [x] Task: Инвентарь переноса `3a30425`
    - [x] По таблице ФР-2 spec и `ls` u7-school (`conductor/`, `.agents-core/`, `.pi/`, `.claude/`, `scripts/`): файл → место в polis → адаптация / не переносится и почему; SHA u7-school на момент копии
    - [x] Как `AGENTS.md` u7-school попадает в Claude Code (в корне нет `CLAUDE.md`) — выяснить, повторить в polis
    - [x] Записать в `inventory.md` трека
- [x] Task: Документы процесса — `conductor/` `a8f64ff`
    - [x] `index.md`, `workflow.md`, `workflow-commands.md`, `workflow-release.md` (сокращённо), `queue.md`, `tracks.md` (перенести этот трек в реестр)
    - [x] `conductor/process/`: листы из `conductor/architecture/` u7-school по инвентарю; `numbering.md` — серии polis (`D-PL-<n>`, `C-DEBT`/`T-DEBT`/`D-DEBT`, `DISC-PL-<n>`) и ссылка на таблицу u7-school
    - [x] `debt/` (README + пустые реестры), `research/index.md`, `archive/`
    - [x] Проверка: `grep` по `conductor/architecture/`, `open-school`, `u7-scl`, `u7-bot`, `ui-spec` — пусто вне `kinship.md`
- [x] Task: Концепция и будущее — `docs/`, `roadmap/`, вход `92dd207`
    - [x] `docs/product.md` (кратко, ссылкой на `vision.md`), `docs/tech-stack.md`, `docs/decisions.md` (решения трека Р-1…Р-4 spec → `D-PL-1…`), `docs/architecture/layout.md` (пакеты по осям)
    - [x] `roadmap/discussion.md` (пустой с шапкой); строка в таблице `docs/README.md`: `roadmap.md` уровня 7 → `roadmap/index.md`
    - [x] `llms.txt`; `docs` в `.dmg/config.json` (`entries`, `exempt`: `conductor/tracks/`, `conductor/archive/`, исходники концепта в корне; концепт `docs/` — в `exempt` только если не проходит бюджеты, с причиной «концепт в работе», запись в `summary.md`)
    - [x] `bunx dmg-core docs --check` зелёный
- [x] Task: Инструкции агентов и скилы `f791399`
    - [x] `AGENTS.md` (адаптированный; блок `dmg-core` — от `sync`), подключение к Claude Code — по инвентарю
    - [x] `.pi/skills/`: `conductor-*`, `architecture`, `questions` — пути новой раскладки; `.claude/skills` → `../.pi/skills`
    - [x] Проверка: в скилах нет ссылок на несуществующие пути (скрипт или `grep` + `ls`)
- [x] Task: Роли и гейт агентов (TDD) `29ba985`
    - [x] Red: тесты `agents-sync`, `agent-gate`, `subagent-config`, `subagent-gate`, `pi-role` из u7-school, пути polis → запуск, падают
    - [x] Green: скрипты; `.agents-core/` (`README.md`, `common.md` проекта, роли `documentarian`, `dmg-security-auditor`); `bun run agents:sync`
    - [x] `.claude/settings.json` (хук `SubagentStop`), `.pi/settings.json`, `.pi/subagent.json`, `.pi/extensions/{subagent,agent-env}`
    - [x] Скрипты `package.json`: `check` полного состава (ФР-3), `*:w`, `agents:*`, `docs:check`, `dmg:*`
    - [x] `bun run check` зелёный; коммит
- [x] Task: Ревью `documentarian` по diff фазы; замечания — по «Хвостам приёмки» `6c11fb7`
- [x] Task: Conductor - User Manual Verification 'Процесс и среда агентов' `3da77c2` (Protocol in workflow.md)

## Фаза 3: Родство, «Труд», итог [checkpoint: cc1c296]

- [x] Task: Родственные проекты (ФР-4) `8626d4d`
    - [x] polis: `conductor/process/kinship.md`, ссылки из `conductor/index.md` и `AGENTS.md`
    - [x] u7-school: строка в `conductor/index.md` и `AGENTS.md`, серия `-PL` в `conductor/architecture/numbering.md`; `bun run docs:check` u7-school; отдельный коммит в `main` u7-school без push, только эти файлы (код и `data/` не трогать)
- [x] Task: Кандидат «Труд» (ФР-5) `df29e29`
    - [x] `roadmap/index.md` (этапы, «Труд» первым), `roadmap/labor.md` (заготовка), `[?]` в `conductor/tracks.md`
    - [x] `docs --check` зелёный
- [x] Task: Свежий читатель — критерий 3 spec (субагент без контекста: по `AGENTS.md` найти процесс, гейт, коммит, решения, долг, будущее); находки — правки навигации `f68fe83`
- [x] Task: Финальный гейт: `bun run check`, `CI=true bun test` против базовой линии; критерии приёмки spec 1–7 по пунктам — в `summary.md` `e5be7d3`
- [x] Task: Итог трека `3972815` — `summary.md` (решения без ответа — Автопилот п. 8), `tracks.md` `[x]`, архив по `workflow.md`, кандидат «общий пакет процесса u7-school + polis» — в `roadmap/discussion.md`
- [x] Task: Conductor - User Manual Verification 'Родство, «Труд», итог' `cc1c296` (Protocol in workflow.md)
