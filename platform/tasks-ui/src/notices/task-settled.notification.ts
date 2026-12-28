import {
  ExternalGetTaskUcDef,
  TaskNoticeEvents,
} from '@polis/domain/projects/contract';
import { NotificationDef } from 'dmg-ui';
import * as v from 'valibot';
import { TaskScreenDef } from '../task/task.screen';
import { TaskFactsVo } from '../words/fact';
import { SAMPLE_IDS, SAMPLE_TEXT, SAMPLE_WORDS } from '../words/sample';
import { SAMPLE_NOTICE } from './notice-payload.sample';

/** Поручение выполнено или от него отказались — автору. */
export const TaskSettledNotificationDef = NotificationDef.define({
  name: 'taskSettled',
  label: 'Поручение закрыто',
  description: 'Поручение выполнили или от него отказались все.',
  event: TaskNoticeEvents.settled,
  recipients: { from: 'payload', fields: ['authorId'] },
  audience: ['Тому, кто поручил'],
  reads: [ExternalGetTaskUcDef],
  data: v.object({
    head: v.pipe(v.string(), v.description('Чем кончилось')),
    text: v.pipe(v.string(), v.description('Что было поручено')),
    facts: TaskFactsVo,
  }),
  links: () => [{ screen: TaskScreenDef, label: 'К задаче' }],
  examples: {
    done: {
      label: 'Выполнено',
      description: 'Исполнитель закрыл задачу.',
      payload: {
        ...SAMPLE_NOTICE,
        outcome: 'done',
        authorId: SAMPLE_IDS.vera,
      },
      data: {
        head: 'Выполнено',
        text: SAMPLE_TEXT,
        facts: [
          { label: 'Кто', text: 'Иван' },
          { label: 'Сделано', text: SAMPLE_WORDS },
        ],
      },
    },
  },
});
