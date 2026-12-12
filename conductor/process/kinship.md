# Родственный проект — open-school

**Назначение:** откуда взят процесс polis и как держать его в ладу с родственным open-school (`~/dev/gis-expert/open-school`): правило сверки, чеклист, соответствие путей.

---

## 1. Происхождение

Процесс polis — **копия с адаптацией** процесса open-school: `main` на `fb93c73` (2026-12-07). Что взято, куда и с какой правкой — инвентарь трека `foundation_20261207`; при архиве трека он удаляется, остаётся в git: `git show 3a30425:conductor/tracks/foundation_20261207/inventory.md`. Скопировано: `conductor/` (workflow, очередь, долг), листы `conductor/architecture/` → `conductor/process/`, скилы `conductor-*`, `architecture`, `questions`, `.agents-core/`, скрипты ролей и гейта с тестами. Не взято: история open-school (пилоты, замеры, архив), курс, бот, данные и прод.

Платформа (`dmg-core`, `dmg-ui`) у проектов общая и правится в своих репо — [platform-edit.md](./platform-edit.md); это не родство, а поставщик.

## 2. Правило

**Важная правка процесса в одном проекте — проверить, не нужна ли та же в другом.** Важная — меняет, как агент ведёт трек: шаг `workflow.md`, скил `conductor-*`, роль или её место в процессе, состав гейта, правило нумерации, лист процесса агентов. Опечатки, пути и школьное (курс, бот, прод) — не важная.

1. Правка в своём проекте — как обычно, своим коммитом.
2. Сверка с чеклистом (§ 3): то же место в родственном проекте.
3. Нужна и там — отдельный коммит в `main` родственного репо, только документы процесса, без push (push и выкатка — Нурболат); код и `data/` не трогать. В своём коммите — строка «родственный: <SHA>».
4. Не нужна или спорно — строка в итоге трека («родственный: не нужно, потому что …») или запись в `roadmap/discussion.md` того репо, где сомнение.

Общий пакет процесса вместо копий — кандидат на обсуждение после трека основы ([discussion.md](../../roadmap/discussion.md)).

## 3. Чеклист сверки

| Что сверять | polis | open-school |
|---|---|---|
| ход трека, гейт, контрольная точка, хвосты приёмки, архив | `conductor/workflow.md`, `workflow-commands.md` | те же |
| скилы conductor | `.pi/skills/conductor-*` | те же |
| скилы `architecture`, `questions` | `.pi/skills/` | те же |
| роли и общий бриф ролей | `.agents-core/` (`common.md` — свой у каждого) | `.agents-core/` |
| процесс агентов, режимы фаз, экономия токенов | `conductor/process/{agents,phase-modes,token-economy,agent-roles}.md` | `conductor/architecture/` — листы с теми же именами |
| состав гейта | `check` в `package.json`, `scripts/{agent-gate,subagent-gate}.ts` | те же (у школы ещё `gen:e2e`) |
| нумерация ID | `conductor/process/numbering.md` — серии polis | `conductor/architecture/numbering.md` — **общая таблица серий** семьи |

Новая серия ID — сначала в общую таблицу open-school, затем в § 2 `numbering.md` polis.

## 4. Соответствие путей

| open-school | polis |
|---|---|
| `conductor/architecture/` (процесс) | `conductor/process/` |
| `conductor/architecture/decisions.md` (`D-OS-<n>`) | `docs/decisions.md` (`D-PL-<n>`) |
| `conductor/architecture/layout.md` | `docs/architecture/layout.md` |
| `conductor/product.md`, `tech-stack.md` | `docs/product.md`, `docs/tech-stack.md` |
| `conductor/roadmap.md`, `conductor/roadmap/` | `roadmap/` в корне |
