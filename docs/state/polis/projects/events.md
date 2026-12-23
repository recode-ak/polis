<!-- dmg-core docs gen — не править -->

# События — [Проекты](index.md)

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="project/stageAccepted"></a>Стадия принята `polis/projects/project/stageAccepted` | Руководитель принял сданную стадию. Приёмка не откатывается: второй раз о той же стадии события не будет. | name: projects.project.stageAccepted; payload: { projectId: string (uuid) — Идентификатор проекта; stage: integer — Номер стадии в проекте } | ← Публикует: [Принять стадию](acceptStage.md) |
