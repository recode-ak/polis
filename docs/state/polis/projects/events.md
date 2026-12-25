<!-- dmg-core docs gen — не править -->

# События — [Проекты](index.md)

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="project/completed"></a>Проект выполнен `polis/projects/project/completed` | Руководитель компании закрыл проект: приняты все стадии плана. Закрытый не открывается. | name: projects.project.completed; payload: { projectId: string (uuid) — Идентификатор проекта } | ← Публикует: [Закрыть проект выполненным](completeProject.md) |
| <a id="project/stageAccepted"></a>Стадия принята `polis/projects/project/stageAccepted` | Руководитель компании принял сданную стадию. Приёмка не откатывается: второй раз о той же стадии события не будет. | name: projects.project.stageAccepted; payload: { projectId: string (uuid) — Идентификатор проекта; stage: integer — Номер стадии в проекте } | ← Публикует: [Принять стадию](acceptStage.md) |
| <a id="project/stopped"></a>Проект остановлен `polis/projects/project/stopped` | Руководитель компании остановил проект; причина — в истории. Закрытый не открывается. | name: projects.project.stopped; payload: { projectId: string (uuid) — Идентификатор проекта } | ← Публикует: [Остановить проект](stopProject.md) |
