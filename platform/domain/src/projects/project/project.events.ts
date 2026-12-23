import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { StageFields } from './project.state';

export const ProjectEvents = EventDef.define('projects.project', {
  stageAccepted: {
    label: 'Стадия принята',
    description:
      'Руководитель принял сданную стадию. Приёмка не откатывается: второй раз о той же стадии события не будет.',
    payload: v.object({
      projectId: F.uuid('проекта'),
      stage: StageFields.stage,
    }),
  },
  completed: {
    label: 'Проект выполнен',
    description:
      'Руководитель закрыл проект: приняты все стадии плана. Закрытый не открывается, репозитории свободны.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
  stopped: {
    label: 'Проект остановлен',
    description:
      'Руководитель остановил проект; причина — в истории. Закрытый не открывается, репозитории свободны.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
});
