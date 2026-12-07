# Технологический стек

**Назначение:** чем и на каких версиях собран polis. Новая зависимость — после обсуждения с Нурболатом (минимум зависимостей), запись — здесь, причина — в [decisions.md](./decisions.md).

---

Состояние на 2026-12-07 (трек `foundation_20261207`).

- **Язык, среда, пакеты:** TypeScript (`typescript` `^7.0.2`, строгий `tsconfig` каркаса), Bun `1.4.4`; workspaces — `platform/*`, `backend/*`, `runners/*` ([layout.md](./architecture/layout.md)).
- **Платформа DMG:** `dmg-core` `#v0.14.0` — весь код проекта: Def, Ar, UC/ER/Job, сборка, раннер CLI, проверки `arch:check` (`dmg-core/arch`), тесты (`dmg-core/testing`), документация (`docs --check`). Форма проекта — `monorepo` (`dmg-core init --profile monorepo`). Вход — `node_modules/dmg-core/llms.txt`, запись по ID — `bunx dmg-core docs show <ID>`.
- **UI на манифестах:** `dmg-ui` `#v0.20.0` — поставщик (`providers` в `.dmg/config.json`): виды `gen`, роли и скил. Слоёв фронта и каналов пока нет — с первым треком UI. Вход — `node_modules/dmg-ui/llms.txt`.
- **Подключение пакетов:** по git-тегу `git+ssh://git@github.com/recode-ak/<пакет>.git#vX.Y.Z` (D-PL-9); как править платформу — [platform-edit.md](../conductor/process/platform-edit.md).
- **Валидация:** `valibot` `^1.5.0`, `@valibot/to-json-schema` `^1.8.0` (ниже теряет `hint` и `sensitive` в JSON Schema входов).
- **Линтинг и форматирование:** Biome `2.5.13`; архитектурные правила — `noRestrictedImports` и GritQL-плагины `dmg-core` (`node_modules/dmg-core/biome-plugins/`).

## Агентная инфраструктура

- **Среды:** Claude Code (основная), pi (внешний исполнитель) — D-PL-8, [environments.md](../conductor/process/environments.md).
- **Роли агентов:** источник — `.agents-core/roles/` (роли пакетов — копии `dmg:sync`, проектные — свои), копии сред — `bun run agents:sync` (D-PL-6).
- **Гейт после субагента:** `scripts/agent-gate.ts` — хук `SubagentStop` в Claude Code, расширение `.pi/extensions/subagent/` в pi.
