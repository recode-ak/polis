# Команды и гейт

**Назначение:** какой командой что проверяется в проекте, как подготовить свежую копию репозитория и поднять пакет платформы.

| Команда | Что делает |
|---|---|
| `bun run check` | гейт любой правки: шаги ниже параллельно и до конца |
| `bun run docs:check` | проверка документов |
| `bun run docs:gen` | пересборка состояния из графа — после правки манифестов; в гейте — `docs:gen:check` |
| `bun run lock:check` | `bun.lock` сходится с `package.json` |
| `bun run lint`, `bun run format` | biome: проверка; автофикс |
| `bun run tslint` | типы |
| `bun run arch:check` | правила раскладки и зависимостей; `--strict` — заглушки `TODO` в манифестах тоже нарушения |
| `bun run test` | тесты |
| `bun run graph` | граф приложения в `.dmg/graph.json` |
| `bunx dmg-core gen` | заготовки модуля, операции, события |
| `bunx dmg-core launch --check` | готов ли проект и описан ли продукт |

Проверок сверх гейта нет.

## Свежая копия

`bun install`, затем `bun run check`.

## Подъём пакета платформы

1. `CHANGELOG.md` пакета — от новой версии до своей; у «Ломает» — «Что сломано» и «Подъём» решения (`bunx dmg-core docs show D-<n>`).
2. Новый тег — в корневом `package.json`: зависимость и, у `dmg-core`, ещё `overrides`. `dmg-ui` поднимается парой: его `peerDependencies` называют нужный `dmg-core`, а bun о несовпадении молчит.
3. `bun install`, `bun run docs:gen`, `bun run check`; `package.json` и `bun.lock` — одним коммитом.
