# Правила в проекте

**Назначение:** как каталог правил платформы применяется в polis. Сам каталог с ID (ARC, DOM, MAN, ERR, API, CODE, TST) — в пакете: `node_modules/dmg-core/docs/reference/rules.md`, правила UI — `node_modules/dmg-ui/docs/reference/rules.md`. Своих ID правил у проекта нет: проверка проекта сверх пакета вводится решением `D-PL-<n>` ([decisions.md](../../docs/decisions.md)) и строкой в таблице ниже.

---

## Где проверяется

- **lint** — `biome.json` корня (`overrides` по пакетам, плагины — `node_modules/dmg-core/biome-plugins/*.grit`: правила DMG принадлежат пакету, корень подключает их из установленного пакета).
- **test** — `bun run arch:check` (`scripts/arch-check.ts`: `ArchChecker` по входу графа `scripts/polis.graph.ts`, учёт долга `DebtChecker` — `scripts/arch-debt.ts`) и контрактные тесты; всё входит в `bun run check`.
- **review** — роль `dmg-reviewer` (текст пакета + общий блок проекта `.agents-core/common.md`).

## Что блокирует, что нет

Блокируют проверки всего кода проекта: домен, kernel, модули, сборка, раннеры (код пакетов проверяется в их репо). ARC-04, ARC-06…08, ARC-13…16 — `arch:check` (`LayerChecker`, `UnitChecker` пакета), lint их не дублирует. Незаполненные `TODO` в описаниях Def (MAN-01) — предупреждение; `arch:check --strict` делает их нарушением.

## Привязка правил к пакетам проекта

| Правило | В проекте |
|---|---|
| ARC-01 | платформа — `dmg-core`; общего пакета приложения нет |
| ARC-02 | домен — `@polis/domain` (`platform/domain`), под ним `@polis/kernel` (`platform/kernel`; видит только корень `dmg-core` и `valibot` — lint) |
| ARC-04 | контракт модуля — `@polis/domain/<m>/contract` (публичны только `contract` и `testing`); модуль домена не импортирует корень `@polis/domain` |
| ARC-06 | прикладной пакет модуля — `backend/<m>` (`@polis/be-<m>`); чужие пакеты, сборка и раннеры — `arch:check` (`LayerChecker`, каталоги слоёв — `gen` в `.dmg/config.json`) |
| ARC-07 | сборка — `@polis/assembly` (`runners/assembly/src`, `gen.assembly`): домен — только `contract`, прикладной пакет — только вход `@polis/be-<m>` |
| ARC-08 | раннеры-процессы — `runners/cli` (список `runners` в `scripts/arch-check.ts`); вызов операций — через приложение |
| ARC-09 | окружение читает только `runners/*/src/main.ts` (lint); `scripts/` — утилиты, вне правила |
| ARC-12 | реестры долга — [conductor/debt/](../debt/README.md), раскладка — `scripts/arch-debt.ts` |
| ARC-14…16 | единицы — пакеты `workspaces`: каждый импорт объявлен в `package.json` единицы (ARC-14), между пакетами — только `exports` (ARC-15), вход графа `scripts/polis.graph.ts` не доходит до реализаций и сборки (ARC-16) |
| ARC-10 | код приложения — `@polis/*` |
| TST-06 | `bun run check` и `bun run arch:check` |
| TST-08 | лишние тесты — признаки Б-n [каталога](../debt/README.md) § 3.1; что и на каком уровне проверять — пирамида пакета (`testing.md` § 3); каждое удаление — строкой «что защищал → где покрыто / почему не нужно» |

## Новая проверка проекта

Какой уровень выбрать для нового свойства — по дешевизне и надёжности: тип (`tsc`), линтер (`biome.json`), `arch:check`, тест, ревью. Общее для потребителей пакета — правило пакета (ID пакета, правка в репо `dmg-core`/`dmg-ui` — [platform-edit.md](./platform-edit.md)); решение проекта ложится так:

1. Решение `D-PL-<n>` в [decisions.md](../../docs/decisions.md) — признак, зона, проверка, цена, как переиграть.
2. Проверка кодом — отдельный модуль в `scripts/` с тестом на данных в памяти, не на настоящем дереве; вызов — в `scripts/arch-check.ts`, дерево проверяет один шаг `arch:check` (входит в `bun run check`).
3. Линтер — вместо шага 2: `override` в `biome.json`; плагины пакета — из `node_modules/dmg-core/biome-plugins/`.
4. Строка в таблице «Привязка правил к пакетам проекта» выше — ID правила пакета или `D-PL-<n>`.

Кандидат в машинную проверку — запись в [discussion.md](../../roadmap/discussion.md) (`DISC-PL-<n>`) со счётом повторов; третье замечание ревью одного вида — повод вернуться к выбору уровня.
