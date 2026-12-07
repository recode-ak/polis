# Раскладка монорепо и состояние

**Назначение:** какие пакеты polis на каких осях `dmg-core` лежат и что из приложения уже есть. Оси и форма `monorepo` — [layers.md](../../node_modules/dmg-core/docs/reference/layers.md) пакета; места каталогов задаёт `.dmg/config.json` ([naming.md](../../conductor/process/naming.md)).

---

## 1. Пакеты по осям

Форма `monorepo` (D-PL-2): каталог оси — пакет `workspaces` со своим `src/`; каждый импорт объявлен (ARC-14), между пакетами — только `exports` (ARC-15). Секция `gen` `.dmg/config.json` — места домена и реализаций; из неё же читают генератор и `arch:check` (`scripts/arch-check.ts`).

| Ось | Пакеты polis |
|---|---|
| Фреймворк | `dmg-core`, `dmg-ui` — по git-тегу (D-PL-9), в проекте только для чтения; как править — [platform-edit.md](../../conductor/process/platform-edit.md) |
| Платформа приложения | `@polis/kernel` (`platform/kernel/src`); `@polis/domain` (`platform/domain/src/<m>`, вход модуля — `@polis/domain/<m>`) |
| Реализации: бэк | `backend/<m>/src` (`@polis/be-<m>`, 1:1 с модулем домена) — пока нет |
| Реализации: фронт | слоёв фронта и каналов нет — появятся с первым треком UI (секция `layers` `.dmg/config.json`) |
| Раннеры | сборка `@polis/assembly` (`runners/assembly`); раннер CLI `@polis/cli` (`runners/cli`) |

Как правила с ID ложатся на пакеты — [rules.md](../../conductor/process/rules.md).

## 2. Состояние

- **Модулей нет.** Первый доменный модуль — «Труд» (кандидат, `roadmap/`); он же станет эталоном проекта ([agents.md](../../conductor/process/agents.md)).
- **Корень сборки:** `runners/assembly/src/app.ts` — приложение каркаса `dmg-core init`; раннер CLI — `APP_DATA_DIR=data bun runners/cli/src/main.ts whoami`. Данные — каталог `APP_DATA_DIR`, git их не хранит.
- **Состав приложения** — `PolisAppDef` (`platform/domain/src/polis.app.ts`); граф — `bun run graph` (вход `scripts/polis.graph.ts`, `.dmg/graph.json` не коммитится); `arch:check` сверяет код с реестром долга [code.md](../../conductor/debt/code.md).
- **Деплой и релиз** — нет; порядок до первой выкатки — [workflow-release.md](../../conductor/workflow-release.md).
