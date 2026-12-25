import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { StageFields } from './project.state';

export const ProjectEvents = EventDef.define('projects.project', {
  stageAccepted: {
    label: 'Стадия принята',
    description:
      'Руководитель компании принял сданную стадию. Приёмка не откатывается: второй раз о той же стадии события не будет.',
    payload: v.object({
      projectId: F.uuid('проекта'),
      stage: StageFields.stage,
    }),
  },
  completed: {
    label: 'Проект выполнен',
    description:
      'Руководитель компании закрыл проект: приняты все стадии плана. Закрытый не открывается.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
  stopped: {
    label: 'Проект остановлен',
    description:
      'Руководитель компании остановил проект; причина — в истории. Закрытый не открывается.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
});
