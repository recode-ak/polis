# Тексты для agora: ловушки в polis

**Назначение:** правки `~/dev/agora` к дню, когда агенты переходят с `chronicle search` на `polis trap`, и что в этот день поставить на машине. Уходит запросом; правит Asema.

**Когда:** в день переключения — после сверки недели «Труда» 2027-01-01 и сразу после повторного переноса ([порядок](./spec.md#переключение-без-перерыва)). Раньше нельзя: итоги в chronicle нужны сверке. В тот же день итоги сессий туда больше не идут, иначе новые ловушки оседали бы в chronicle; сам сервис ещё две недели отвечает открытым сессиям. Одна строка уходит раньше, [в день выкатки](#в-день-выкатки).

## В день выкатки

`knowledge/environment/server.md`, строка «open-polis, приём сессий»: вместо «только `/session-parts` и `/projects`, остальное 404» — «только `/session-parts`, `/projects` и `/traps/`, остальное 404».

## `knowledge/agents.md`

Раздел «База знаний и итоги сессий (сервис `chronicle`)» — целиком:

```markdown
## Ловушки (`polis trap`)

- **Искать (`recall`)** — при неожиданной ошибке (компиляция, runtime, тесты, линтер, git, ssh, деплой) или странном поведении инструмента **до того, как чинить**: `polis trap find '<дословный текст ошибки>'`, затем `polis trap show <номер>`. Перед обычной задачей не нужен.
- **Записать** — сразу, как понял причину и проверил решение: `polis trap add '<что ломается>' --symptom '<строка ошибки>' --cause '…' --fix '…'`. Только ошибки инструментов и окружения, на которых другой потеряет время; практики и решения — в документацию проектов. Само из сессии больше ничего не запишется.
- Решение неверно — `polis trap edit`, ошибки больше не бывает — `polis trap stale`. Остальное — `polis trap --help`.
- Итогов сессий больше нет: сделанное собирает polis из файлов сессий сам, а агент говорит о нём командой `polis work`.
```

В разделе «Команды оболочки: не читать stdin» слово `recall` остаётся верным.

## `knowledge/tools/chronicle.md`

Лист — целиком:

```markdown
# chronicle — выключается

Итоги сессий собирает polis («Труд»), ловушки — `polis trap`: правила — в [../agents.md](../agents.md), подробно — `docs/guides/client.md` в `polis`. Не искать здесь и ничего сюда не слать. Сервис ещё отвечает сессиям, открытым до перехода; условия и порядок снятия — `docs/roadmap/chronicle-off.md` в `polis`.
```

## По строке

| Файл | Было | Стало |
|---|---|---|
| `knowledge/environment/server.md` | Симптомы и решения по серверу — в chronicle: `chronicle search "<текст ошибки>"` | Симптомы и решения по серверу — в ловушках polis: `polis trap find '<текст ошибки>'` |
| `knowledge/environment/deepseek.md` | Ловушки «симптом → причина → решение» уходят в chronicle с итогом сессии | Ловушки «симптом → причина → решение» — `polis trap add` |
| `knowledge/environment/machine.md` | CLI инструментов — `~/.local/bin` (`herald`, `chronicle`, `gh`) | … (`herald`, `chronicle`, `polis`, `gh`) |
| `knowledge/projects/index.md` | итоги сессий агентов и база ловушек; уйдёт в polis («Труд») | выключается: работа и ловушки — в polis |
| `index.md` | неожиданная ошибка; как устроены итоги сессий → `tools/chronicle.md` | неожиданная ошибка → раздел «Ловушки» в `knowledge/agents.md` |
| `knowledge/tools/pi.md` | пакет chronicle (`integrations/pi`, итог сессии); «herald и chronicle в ней не включаются» | пакета нет; «herald в ней не включается» |
| `README.md`, `AGENTS.md` | ловушек (они в chronicle) | ловушек (они в polis) |

`environment/deploy.md` и строка `environment/server.md` с портом говорят о самом сервисе — их правят, когда он снят. В разделах листов, где chronicle назван среди инструментов, менять нечего.

## На машине, в день переключения

1. Файл клиента стоит с [выкатки](../2026-12-29-release-v0.24.0/work.md#что-на-ноутбук). Проверка: `polis trap find 'command not found'` отвечает ловушками, а не `polis ответил 404`.
2. `~/.claude/settings.json`: в `PostToolUseFailure` вместо `chronicle hint --hook` — `polis trap hint`, рядом оба не держать: подсказка придёт дважды. Хук `SessionEnd` с `chronicle finish` убрать.
3. Навык: ссылка `~/.claude/skills/recall` — на `runners/client/skills/recall` основной копии polis.
4. pi: пакет chronicle из `~/.pi/agent/settings.json` убрать, в нём итоги и прежний навык; `~/.pi/agent/skills/recall` — такая же ссылка.
5. `~/.claude/statusline.sh`, строка 25: вывод `chronicle statusline` убрать, состояния итогов больше нет.
6. Недоставленные итоги: `chronicle outbox list` пуст — до повторного переноса, иначе их ловушки пропадут.
