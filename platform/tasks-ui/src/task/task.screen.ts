import {
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalCancelTaskUcDef,
  ExternalCompleteTaskUcDef,
  ExternalDeclineTaskUcDef,
  ExternalGetTaskUcDef,
  ExternalTakeTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, F } from 'dmg-core';
import { ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { TaskFactsVo } from '../words/fact';
import { SAMPLE_FACTS, SAMPLE_IDS, SAMPLE_TEXT } from '../words/sample';
import { LATE } from '../words/task-refusals';
import { LEAVE, LEFT } from '../words/texts';

const flag = (about: string) => v.pipe(v.boolean(), v.description(about));

const SEEN = 'Её увидят все, кому видна задача';

/** Поле причины: свои слова вопроса у отказа и у отмены. */
const reason = (label: string, hint = SEEN) =>
  ({
    name: 'reason',
    meaning: { label, hint },
  }) as const;

/** Одно поручение: что с ним и что с ним может сделать этот человек. */
export const TaskScreenDef = ScreenDef.define({
  name: 'task',
  label: 'Поручение',
  description: 'Что поручено, кому, к какому дню и чем кончилось.',
  params: v.strictObject({ taskId: F.uuid('задачи') }),
  reads: [ExternalGetTaskUcDef, ExternalListPolisesUcDef],
  data: v.object({
    text: v.pipe(v.string(), v.description('Что сделать')),
    state: v.pipe(v.string(), v.description('Состояние словами')),
    facts: TaskFactsVo,
    vacant: flag('Открыта, а делать некому'),
    does: flag('Человек её делает'),
    asked: flag('Человеку предложили, и он не отказался'),
    gave: flag('Человек её поставил, и она открыта'),
    last: flag('Откажется — задача закроется: больше она никому не предложена'),
  }),
  actions: {
    take: {
      label: 'Беру',
      description: 'Человек из списка берёт задачу себе.',
      uc: ExternalTakeTaskUcDef,
    },
    complete: {
      label: 'Выполнено',
      description: 'Исполнитель закрывает задачу сделанной.',
      uc: ExternalCompleteTaskUcDef,
      confirm: {
        label: 'Задача выполнена?',
        description: 'Она закроется, открыть её снова нельзя.',
      },
    },
    decline: {
      label: 'Отказаться',
      description: 'Отказывается единственный, и задача закрывается.',
      uc: ExternalDeclineTaskUcDef,
      fields: [
        reason('Причина отказа', `После отказа задача закроется. ${SEEN}`),
      ],
    },
    declineListed: {
      label: 'Отказаться',
      description: 'Отказывается один из списка, задача ждёт остальных.',
      uc: ExternalDeclineTaskUcDef,
      fields: [reason('Причина отказа')],
    },
    cancel: {
      label: 'Отменить',
      description: 'Автор отменяет задачу и говорит почему.',
      uc: ExternalCancelTaskUcDef,
      fields: [reason('Причина отмены')],
    },
    leave: LEAVE,
  },
  exits: { left: LEFT },
  notes: {
    closed: {
      label: LATE.closed,
      description: 'Кто-то закрыл раньше; экран свежий.',
    },
    taken: {
      label: LATE.taken,
      description: 'Её взяли или поручили раньше; экран свежий.',
    },
    declined: {
      label: LATE.declined,
      description: 'Прошлый отказ прошёл; экран свежий.',
    },
    elsewhere: {
      label: LATE.elsewhere,
      description: 'Полис ведёт другое приложение: отсюда её не изменить.',
    },
    ofApp: {
      label: LATE.ofApp,
      description: 'Задачу открыло приложение: люди её не меняют.',
    },
    notYours: {
      label: LATE.notYours,
      description: 'Права на действие у человека больше нет.',
    },
  },
  catches: [
    TaskErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    TaskErrors.CLOSED,
    TaskErrors.TAKEN,
    TaskErrors.ALREADY_DECLINED,
    PolisErrors.OWNER_APP_OTHER,
    CoreErrors.ACCESS_DENIED,
    // С полем человек остаётся на форме, а без него ушёл бы на экран.
    { error: CoreErrors.SERVICE_UNAVAILABLE, field: 'reason' },
  ],
  examples: {
    active: {
      label: 'В работе',
      description: 'Смотрит исполнитель.',
      params: { taskId: SAMPLE_IDS.task },
      data: {
        text: SAMPLE_TEXT,
        state: 'В работе',
        facts: SAMPLE_FACTS,
        vacant: false,
        does: true,
        asked: false,
        gave: false,
        last: true,
      },
    },
    vacant: {
      label: 'Делать некому',
      description: 'Все, кому предложили, ушли; смотрит автор.',
      params: { taskId: SAMPLE_IDS.task },
      data: {
        text: SAMPLE_TEXT,
        state: 'Ждёт, кто возьмёт',
        facts: SAMPLE_FACTS,
        vacant: true,
        does: false,
        asked: false,
        gave: true,
        last: false,
      },
    },
  },
});
