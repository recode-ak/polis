import { PolisErrors } from '@polis/domain/polis/contract';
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
import { FactsVo } from '../words/fact';
import { SAMPLE_FACTS, SAMPLE_IDS, SAMPLE_TEXT } from '../words/sample';
import { LEAVE, LEFT } from '../words/texts';

const flag = (about: string) => v.pipe(v.boolean(), v.description(about));

/** Поле причины: свои слова вопроса у отказа и у отмены. */
const reason = (label: string) =>
  ({
    name: 'reason',
    meaning: { label, hint: 'Её увидят все, кому видна задача' },
  }) as const;

/** Одно поручение: что с ним и что с ним может сделать этот человек. */
export const TaskScreenDef = ScreenDef.define({
  name: 'task',
  label: 'Поручение',
  description: 'Что поручено, кому, к какому дню и чем кончилось.',
  params: v.strictObject({ taskId: F.uuid('задачи') }),
  reads: [ExternalGetTaskUcDef],
  data: v.object({
    text: v.pipe(v.string(), v.description('Что сделать')),
    state: v.pipe(v.string(), v.description('Состояние словами')),
    facts: FactsVo,
    vacant: flag('Открыта, а делать некому'),
    does: flag('Человек её делает'),
    asked: flag('Человеку предложили, и он не отказался'),
    gave: flag('Человек её поставил, и она открыта'),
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
      description: 'Человек отказывается и говорит почему.',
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
      label: 'Задачу уже закрыли.',
      description: 'Кто-то закрыл раньше; экран свежий.',
    },
    taken: {
      label: 'Задачу уже делают.',
      description: 'Её взяли или поручили раньше; экран свежий.',
    },
    declined: {
      label: 'От этой задачи уже был отказ.',
      description: 'Прошлый отказ прошёл; экран свежий.',
    },
    elsewhere: {
      label: 'Эту задачу ведут в другом приложении.',
      description: 'Полис ведёт другое приложение: отсюда её не изменить.',
    },
  },
  catches: [
    TaskErrors.NOT_FOUND,
    TaskErrors.CLOSED,
    TaskErrors.TAKEN,
    TaskErrors.ALREADY_DECLINED,
    PolisErrors.OWNER_APP_OTHER,
    CoreErrors.SERVICE_UNAVAILABLE,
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
      },
    },
  },
});
