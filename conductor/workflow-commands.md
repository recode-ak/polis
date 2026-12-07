# Команды и коммиты

**Назначение:** справочник к [workflow.md](./workflow.md): чем проверять и как оформлять коммит.

## Команды

```bash
bun install                 # зависимости

bun run check               # гейт перед коммитом: всё ниже разом
bun run dmg:check           # копии ролей и скилов пакетов (dmg-core sync --check)
bun run dmg:sync            # обновить копии ролей и скилов пакетов
bun run agents:check        # копии ролей по средам (claude, pi)
bun run agents:sync         # собрать копии ролей по средам
bun run docs:check          # дерево документации: бюджеты, подписи, ссылки, ID
bun run lint                # biome, только проверка
bun run format              # biome с автофиксом
bun run tslint              # tsc --noEmit
bun run arch:check          # правила раскладки, зависимостей и долга
bun test                    # тесты; CI=true — однократно
bun test --coverage         # покрытие — сигнал, порога нет

bun run graph               # граф приложения (dmg-core graph)
bun run scripts/agent-gate.ts   # гейт по затронутым пакетам — после субагента
APP_DATA_DIR=data bun runners/cli/src/main.ts whoami   # раннер CLI
```

Пакет workspace — путь каталога: `platform/<p>`, `backend/<m>`, `runners/<r>`.

```bash
bun run test:w <путь>       # тесты пакета
bun run lint:w <путь>       # biome пакета
bun run tslint:w <путь>     # tsc пакета
bun run check:w <путь>      # все три
```

Данные — каталог `APP_DATA_DIR` раннера (`data/` в git не хранится); агенты данные не трогают ([process/agents.md](./process/agents.md) § 6).

## Коммит

```
<тип>(<область>): <описание по-русски>

[тело: что и почему]

Co-Authored-By: <модель> <noreply@anthropic.com>
```

| Тип | Когда |
|---|---|
| `feat` | новая функциональность |
| `fix` | исправление бага |
| `refactor` | изменение кода без смены поведения |
| `test` | только тесты |
| `docs` | только документация |
| `chore` | обслуживание, `chore(release)` — релиз |
| `wip` | передача посреди задачи при красном `check` (скил `conductor-implement`, «Остановка») |
| `conductor(plan\|checkpoint\|summary)` | отметки плана, контрольная точка, итог трека |

- Коммит — при зелёном `bun run check` (кроме `wip`); строка `Co-Authored-By` — та, что задаёт подсказка сессии агента.
- После коммита задачи — git note со сводкой (`git notes add -m "<задача, что изменено, файлы, причина>" <sha>`), затем отдельный коммит `conductor(plan)` с отметкой `[x]` и SHA ([workflow.md](./workflow.md) «Рабочий процесс задач», шаги 6–7).
- Автор — глобальная настройка git; опубликованную историю не переписывать.
- Push — только с подтверждения Нурболата ([workflow-release.md](./workflow-release.md)).
