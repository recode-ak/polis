import { ProcessDef } from 'dmg-core';
import {
  AcceptStageUcDef,
  AddStageUcDef,
  RemoveStageUcDef,
  ReturnStageUcDef,
  SplitStageUcDef,
  StartStageUcDef,
  StopProjectUcDef,
  SubmitStageUcDef,
} from '../projects/contract';

/**
 * Путь одной стадии. Вне процесса — остальное о проекте, правка текста, срока
 * и слов и чтения: стадию они не двигают.
 */
export const StageAcceptanceProcessDef = ProcessDef.define({
  name: 'stage-acceptance',
  label: 'Приёмка стадии',
  description:
    'От места в плане до приёмки. Сдаёт руководитель проекта или организатор управляющего полиса, принимает и возвращает названный принимающий, а не назван — организатор; принятая назад не возвращается, доделка — новая стадия. Пока стадия не сдана, её можно убрать или разделить; части идут своим путём сначала. Остановили проект — путь его стадий, кроме принятых, обрывается.',
  actors: {
    organizer: 'Организатор управляющего полиса',
    manager: 'Руководитель проекта',
    acceptor: 'Принимающий, если он назван',
  },
  outcomes: {
    accepted: 'Принята',
    removed: 'Убрана из плана',
    split: 'Разделена на части',
    stopped: 'Проект остановлен',
  },
  stages: {
    planned: {
      label: 'Дальше по плану',
      description:
        'Стадию добавляют в план: что будет готово и как это проверить. Потом её начинают.',
      who: ['manager', 'organizer'],
      operations: [
        AddStageUcDef,
        StartStageUcDef,
        SplitStageUcDef,
        RemoveStageUcDef,
        StopProjectUcDef,
      ],
      next: [
        { when: 'начата', to: 'started' },
        { when: 'убрана', outcome: 'removed' },
        { when: 'разделена', outcome: 'split' },
        { when: 'проект остановлен', outcome: 'stopped' },
      ],
    },
    started: {
      label: 'Идёт',
      description:
        'Делают обещанное; готово — сдают и говорят, где посмотреть.',
      who: ['manager', 'organizer'],
      operations: [
        SubmitStageUcDef,
        SplitStageUcDef,
        RemoveStageUcDef,
        StopProjectUcDef,
      ],
      next: [
        { when: 'сдана', to: 'submitted' },
        { when: 'убрана', outcome: 'removed' },
        { when: 'разделена', outcome: 'split' },
        { when: 'проект остановлен', outcome: 'stopped' },
      ],
    },
    submitted: {
      label: 'Ждёт приёмки',
      description:
        'Назван принимающий — смотрит и решает только он, сколько бы ни пришлось ждать; ушёл из полиса — организатор называет другого или снимает. Не назван — организатор смотрит сам или показывает заказчику и называет, с чьих слов решил: заказчика или своих. Приняли — записаны слова приёмки, вернули — что доделать. Остановить проект может организатор и сейчас.',
      who: ['acceptor', 'organizer'],
      operations: [AcceptStageUcDef, ReturnStageUcDef, StopProjectUcDef],
      next: [
        { when: 'принята', outcome: 'accepted' },
        { when: 'возвращена с замечанием', to: 'started' },
        { when: 'проект остановлен', outcome: 'stopped' },
      ],
    },
  },
});
