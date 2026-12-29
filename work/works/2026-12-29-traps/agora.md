# Тексты для agora: ловушки в polis

**Назначение:** правки `~/dev/agora` к дню, когда агенты переходят с `chronicle search` на `polis trap`, и что в этот день поставить на машине. Уходит запросом; правит Asema.

**Когда:** после выкатки «Ловушек», переноса прежних и сверки — не раньше: до этого база в polis пуста. Правки, хук и навык — в один день. Итоги сессий остаются в chronicle до его выключения ([условия](../../../docs/roadmap/chronicle-off.md)).

## `knowledge/agents.md`

Раздел «База знаний и итоги сессий (сервис `chronicle`)» — целиком:

```markdown
## Ловушки (`polis trap`) и итоги сессий

- **Искать (`recall`)** — при неожиданной ошибке (компиляция, runtime, тесты, линтер, git, ssh, деплой) или странном поведении инструмента **до того, как чинить**: `polis trap find '<дословный текст ошибки>'`, затем `polis trap show <номер>`. Перед обычной задачей не нужен.
- **Записать** — сразу, как понял причину и проверил решение: `polis trap add '<что ломается>' --symptom '<строка ошибки>' --cause '…' --fix '…'`. Только ошибки инструментов и окружения, на которых другой потеряет время; практики и решения — в документацию проектов. Само из сессии больше ничего не запишется.
- Решение неверно — `polis trap edit`, ошибки больше не бывает — `polis trap stale`. Остальное — `polis trap --help`.
- **Итог сессии** (что сделано, активное время) пока собирает `chronicle`, сам, при завершении: в pi — при `/new` (или `/clear` из Telegram), `/resume`, `/fork` или выходе; в Claude Code — при `/clear` или выходе. Диагностика: `~/.local/state/chronicle/finish.log`, `chronicle outbox list`.
```

В разделе «Команды оболочки: не читать stdin» слово `recall` остаётся верным.

## `knowledge/tools/chronicle.md`

Раздел «Ловушки (`recall`)» — целиком:

```markdown
## Ловушки

Переехали в polis: `polis trap find '<дословный текст ошибки>'`. Правила — в [../agents.md](../agents.md), подробно — `docs/guides/client.md` в `polis`. В chronicle не искать и записей туда не ждать.
```

В «Итог сессии» убрать «кандидаты в ловушки».

## По строке

| Файл | Было | Стало |
|---|---|---|
| `knowledge/environment/server.md` | Симптомы и решения по серверу — в chronicle: `chronicle search "<текст ошибки>"` | Симптомы и решения по серверу — в ловушках polis: `polis trap find '<текст ошибки>'` |
| `knowledge/environment/deepseek.md` | Ловушки «симптом → причина → решение» уходят в chronicle с итогом сессии | Ловушки «симптом → причина → решение» — `polis trap add` |
| `knowledge/environment/machine.md` | CLI инструментов — `~/.local/bin` (`herald`, `chronicle`, `gh`) | … (`herald`, `chronicle`, `polis`, `gh`) |
| `knowledge/projects/index.md` | итоги сессий агентов и база ловушек; уйдёт в polis («Труд») | итоги сессий агентов; ловушки уже в polis, остальное уйдёт в «Труд» |
| `index.md` | неожиданная ошибка; как устроены итоги сессий → `tools/chronicle.md` | как устроены итоги сессий → `tools/chronicle.md`; неожиданная ошибка → `polis trap find`, правила в `agents.md` |
| `README.md`, `AGENTS.md` | ловушек (они в chronicle) | ловушек (они в polis) |

`sessions/top.md`, `environment/deploy.md` и `tools/pi.md` говорят о самом chronicle — не меняются.

## На машине, в тот же день

1. Файл клиента: `runners/client/src/main.ts` из выпущенной версии — в `~/.local/share/polis-client/main.ts` (там версия от 25 декабря, `polis trap` она не знает). Проверка: `polis trap find 'command not found'` отвечает ловушками или `ничего похожего`, а не `polis ответил 404`.
2. `~/.claude/settings.json`, `PostToolUseFailure`: `chronicle hint --hook` заменить на `polis trap hint`. Рядом оба не держать: подсказка придёт дважды.
3. Навык: ссылка `~/.claude/skills/recall` — на `runners/client/skills/recall` основной копии polis.
4. pi: такая же ссылка `~/.pi/agent/skills/recall`, а у пакета chronicle в `~/.pi/agent/settings.json` навыки выключить, иначе их два с одним именем: строку пакета заменить на `{ "source": "../../dev/tools/chronicle/integrations/pi", "skills": [] }`. Расширение пакета остаётся: оно собирает итоги.

`SessionEnd` → `chronicle finish` и строка статуса остаются до выключения chronicle.
