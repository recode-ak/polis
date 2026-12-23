import { ProcessDef } from 'dmg-core';
import {
  AcceptStageUcDef,
  AddStageUcDef,
  RemoveStageUcDef,
  ReturnStageUcDef,
  SplitStageUcDef,
  StartStageUcDef,
  SubmitStageUcDef,
} from '../projects/contract';

/**
 * Путь одной стадии. Вне процесса — заведение проекта, правка текста,
 * срока и слов и чтения: стадию они не двигают.
 */
export const StageAcceptanceProcessDef = ProcessDef.define({
  name: 'stage-acceptance',
  label: 'Приёмка стадии',
  description:
    'От места в плане до приёмки. Сдаёт ведущий или руководитель, принимает и возвращает только руководитель; принятая назад не возвращается, доделка — новая стадия. Пока стадия не сдана, её можно убрать или разделить; части идут своим путём сначала.',
  actors: { leader: 'Руководитель', manager: 'Ведущий проекта' },
  outcomes: {
    accepted: 'Принята',
    removed: 'Убрана из плана',
    split: 'Разделена на части',
  },
  stages: {
    planned: {
      label: 'Дальше по плану',
      description:
        'Стадию добавляют в план: что будет готово и как это проверить. Потом её начинают.',
      who: ['manager', 'leader'],
      operations: [
        AddStageUcDef,
        StartStageUcDef,
        SplitStageUcDef,
        RemoveStageUcDef,
      ],
      next: [
        { when: 'начата', to: 'started' },
        { when: 'убрана', outcome: 'removed' },
        { when: 'разделена', outcome: 'split' },
      ],
    },
    started: {
      label: 'Идёт',
      description:
        'Делают обещанное; готово — сдают и говорят, где посмотреть.',
      who: ['manager', 'leader'],
      operations: [SubmitStageUcDef, SplitStageUcDef, RemoveStageUcDef],
      next: [
        { when: 'сдана', to: 'submitted' },
        { when: 'убрана', outcome: 'removed' },
        { when: 'разделена', outcome: 'split' },
      ],
    },
    submitted: {
      label: 'Ждёт приёмки',
      description:
        'Руководитель смотрит сам или показывает заказчику и записывает слова приёмки или что доделать.',
      who: ['leader'],
      operations: [AcceptStageUcDef, ReturnStageUcDef],
      next: [
        { when: 'принята', outcome: 'accepted' },
        { when: 'возвращена с замечанием', to: 'started' },
      ],
    },
  },
});
