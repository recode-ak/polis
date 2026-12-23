import { ProcessDef } from 'dmg-core';
import {
  AcceptStageUcDef,
  AddStageUcDef,
  StartStageUcDef,
  SubmitStageUcDef,
} from '../projects/contract';

/**
 * Путь одной стадии. Вне процесса — заведение проекта и чтение: стадию они
 * не двигают.
 */
export const StageAcceptanceProcessDef = ProcessDef.define({
  name: 'stage-acceptance',
  label: 'Приёмка стадии',
  description:
    'От места в плане до приёмки. Сдаёт ведущий или руководитель, принимает только руководитель; принятая назад не возвращается, доделка — новая стадия.',
  actors: { leader: 'Руководитель', manager: 'Ведущий проекта' },
  outcomes: { accepted: 'Принята' },
  stages: {
    planned: {
      label: 'Дальше по плану',
      description:
        'Стадию добавляют в план: что будет готово и как это проверить. Потом её начинают.',
      who: ['manager', 'leader'],
      operations: [AddStageUcDef, StartStageUcDef],
      next: [{ when: 'начата', to: 'started' }],
    },
    started: {
      label: 'Идёт',
      description:
        'Делают обещанное; готово — сдают и говорят, где посмотреть.',
      who: ['manager', 'leader'],
      operations: [SubmitStageUcDef],
      next: [{ when: 'сдана', to: 'submitted' }],
    },
    submitted: {
      label: 'Ждёт приёмки',
      description:
        'Руководитель смотрит сам или показывает заказчику и записывает слова приёмки.',
      who: ['leader'],
      operations: [AcceptStageUcDef],
      next: [{ when: 'принята', outcome: 'accepted' }],
    },
  },
});
