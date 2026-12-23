<!-- dmg-core docs gen — не править -->

# Ошибки — [Проекты](index.md)

Связь «Перехватывает ошибку» — у экрана или действия уведомления свой ответ на этот отказ; без неё человек видит текст ошибки. Граф не знает доступности действий: отказ без перехвата может до человека не дойти — действие скрыто или недоступно (код экрана).

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="project/PROJECT_MANAGER_NOT_MEMBER"></a>Вести проект может только член компании `polis/projects/project/PROJECT_MANAGER_NOT_MEMBER` | Человек, которого назвали ведущим, сейчас не член компании. | kind: conflict; payload: { managerId: string (uuid) — Идентификатор ведущего проекта } | ← Отказывает ошибкой: [Завести проект](createProject.md), [Ведущий — член компании](project.md#managerIsMember) |
| <a id="project/PROJECT_NAME_TAKEN"></a>Имя занято `polis/projects/project/PROJECT_NAME_TAKEN` | Имя стоит у другого проекта этой компании. Регистр и лишние пробелы не в счёт. | kind: conflict; payload: { name: string — Имя проекта } | ← Отказывает ошибкой: [Завести проект](createProject.md), [Имя свободно в компании](project.md#nameFree) |
| <a id="project/PROJECT_NOT_FOUND"></a>Проекта нет `polis/projects/project/PROJECT_NOT_FOUND` | Проекта с таким идентификатором нет. | kind: not_found; payload: { projectId: string (uuid) — Идентификатор проекта } | ← Отказывает ошибкой: [Принять стадию](acceptStage.md), [Добавить стадию](addStage.md), [Проект](getProject.md), [Начать стадию](startStage.md), [Сдать стадию](submitStage.md) |
| <a id="project/PROJECT_STAGE_NOT_FOUND"></a>Стадии нет `polis/projects/project/PROJECT_STAGE_NOT_FOUND` | В плане проекта нет стадии с таким номером. | kind: not_found; payload: { stage: integer — Номер стадии в проекте } | ← Отказывает ошибкой: [Принять стадию](acceptStage.md), [Добавить стадию](addStage.md), [Начать стадию](startStage.md), [Сдать стадию](submitStage.md) |
| <a id="project/PROJECT_STAGE_WRONG_STATE"></a>Стадия не в том состоянии `polis/projects/project/PROJECT_STAGE_WRONG_STATE` | Начинают ту, что дальше, сдают ту, что идёт, принимают сданную. Принятая не возвращается: доделка — новая стадия. | kind: conflict; payload: { stage: integer — Номер стадии в проекте; state: "next" \| "started" \| "submitted" \| "accepted" — Состояние стадии: дальше, идёт, сдана, принята } | ← Отказывает ошибкой: [Принять стадию](acceptStage.md), [Начать стадию](startStage.md), [Сдать стадию](submitStage.md) |
