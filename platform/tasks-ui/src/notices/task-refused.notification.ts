import {
  ExternalGetTaskUcDef,
  TaskNoticeEvents,
} from '@polis/domain/projects/contract';
import { NotificationDef } from 'dmg-ui';
import * as v from 'valibot';
import { TaskScreenDef } from '../task/task.screen';
import { SAMPLE_IDS, SAMPLE_TEXT } from '../words/sample';
import { SAMPLE_NOTICE } from './notice-payload.sample';

/** Отказался один из списка, задача ждёт остальных — автору. */
export const TaskRefusedNotificationDef = NotificationDef.define({
  name: 'taskRefused',
  label: 'Отказ от поручения',
  description: 'Один из списка отказался, задача ждёт остальных.',
  event: TaskNoticeEvents.refused,
  recipients: { from: 'payload', fields: ['authorId'] },
  audience: ['Тому, кто поручил'],
  reads: [ExternalGetTaskUcDef],
  data: v.object({
    text: v.pipe(v.string(), v.description('Что было поручено')),
    who: v.pipe(v.string(), v.description('Кто отказался')),
  }),
  links: () => [{ screen: TaskScreenDef, label: 'К задаче' }],
  examples: {
    one: {
      label: 'Отказался один',
      description: 'Остальные ещё могут взять.',
      payload: {
        ...SAMPLE_NOTICE,
        personId: SAMPLE_IDS.ivan,
        authorId: SAMPLE_IDS.vera,
      },
      data: { text: SAMPLE_TEXT, who: 'Иван' },
    },
  },
});
