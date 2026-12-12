# Генератор в проекте

**Назначение:** как генератор пакета работает в polis. Сокращения, структура, имена и сам генератор — документация платформы: `node_modules/dmg-core/docs/reference/naming.md`, генератор — `node_modules/dmg-core/docs/reference/gen.md`.

---

## Команда и раскладка

`bunx dmg-core gen …` — генератор из документации пакета. Раскладка — секция `gen` в `.dmg/config.json`:

| Поле | Значение в проекте |
|---|---|
| `kernel` | `platform/kernel/src` |
| `domain` | `platform/domain/src/{m}` |
| `backend` | `backend/{m}/src` |
| `assembly` | `runners/assembly/src` — сборка |
| `domainImport` | `@polis/domain/{m}` |
| `package` | `@polis/be-{m}` — имя прикладного пакета; `gen module` объявляет его в `runners/assembly/package.json` |
| `appDef` | `platform/domain/src/polis.app.ts` — генератор вставляет новый модуль в `modules` |

**Имя приложения — `polis`** (`PolisAppDef`, корневой сегмент `id` графа) — имя корневого пакета `@polis/polis` без scope, по правилу пакета.

Из того же файла `arch:check` берёт каталоги слоёв (`scripts/arch-check.ts`: `GenLayout.dirs()`, места слоёв поставщиков — `layerDirs()`; слой поставщика без места — ARC-13), поэтому генератор и проверка не расходятся.

## Новый прикладной пакет

`bunx dmg-core gen module <m> --write`, затем `bun install`. При `gen.package` генератор сам пишет пакет `backend/<m>/`: `package.json` (`@polis/be-<m>`, `exports` `"."` — `src/index.ts`, зависимости `dmg-core`, `valibot`, `@polis/domain`), `tsconfig.json` (`include: ["src"]`) и `@polis/be-<m>` в `runners/assembly/package.json` (`naming.md` пакета § 1, `gen.md` пакета — поле `package`). Руками:

- в `package.json` — `scripts` `lint`, `tslint`, `format`, `check` (по `check` `scripts/agent-gate.ts` проверяет пакет отдельно, без него гейт идёт полным `check`); зависимости — ровно то, что пакет импортирует (ARC-14): `valibot` — только при схемах; другие `be-*` не объявляются (ARC-06);
- `src/index.ts`: `export { create<M>Module, type <M>Deps } from './<m>.module';`.

Вход модуля домена для других — `contract.ts`: генератор создаёт заготовку, дальше он пишется по образцу учебного модуля пакета (скил `dmg-architecture`). Второй вход — `testing.ts`: фикстуры владельца для тестов зависимых (`@polis/domain/<m>/testing`), импортирует только тестовый код.

## Фронт

Слоёв фронта и каналов пока нет: появятся с первым треком UI. Тогда — виды поставщика `dmg-ui` (`providers` в `.dmg/config.json`; гайд — `node_modules/dmg-ui/docs/guides/gen-kinds.md`), места слоёв — секция `layers` того же файла, и этот раздел — по образцу родственного open-school.
