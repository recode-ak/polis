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
