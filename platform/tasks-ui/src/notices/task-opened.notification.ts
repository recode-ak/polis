import {
  ExternalGetTaskUcDef,
  TaskNoticeEvents,
} from '@polis/domain/projects/contract';
import { NotificationDef, PlugShow } from 'dmg-ui';
import * as v from 'valibot';
import { MyTasksScreenDef } from '../my-tasks/my-tasks.screen';
import { TaskScreenDef } from '../task/task.screen';
import { TaskKindSocketDef } from '../task-kind.socket';
import { TaskFactsVo } from '../words/fact';
import { SAMPLE_CASE, SAMPLE_IDS, SAMPLE_TEXT } from '../words/sample';
import { SAMPLE_NOTICE } from './notice-payload.sample';

/** «Новая задача» — тому, кому она досталась. */
export const TaskOpenedNotificationDef = NotificationDef.define({
  name: 'taskOpened',
  label: 'Новая задача',
  description: 'Человеку досталось поручение или задача приложения.',
  event: TaskNoticeEvents.opened,
  recipients: { from: 'payload', fields: ['personId'] },
  audience: ['Тому, кому досталась задача'],
  reads: [ExternalGetTaskUcDef],
  data: v.object({
    line: v.pipe(
      v.optional(v.string()),
      v.description('Что сделать; нет — polis не ответил'),
    ),
    facts: TaskFactsVo,
    many: v.pipe(
      v.boolean(),
      v.description('Предложена нескольким, сделает один'),
    ),
    case: v.pipe(
      v.optional(PlugShow.schema(TaskKindSocketDef)),
      v.description('Показ карточки; нет — поручение или карточки у вида нет'),
    ),
  }),
  sockets: [{ socket: TaskKindSocketDef, at: 'case' }],
  links: () => [
    { screen: MyTasksScreenDef, label: 'К задаче' },
    { screen: TaskScreenDef, label: 'К задаче' },
  ],
  examples: {
    errand: {
      label: 'Поручение',
      description: 'Предложено нескольким.',
      payload: { ...SAMPLE_NOTICE, personId: SAMPLE_IDS.ivan },
      data: {
        line: SAMPLE_TEXT,
        facts: [
          { label: 'От кого', text: 'Вера' },
          { label: 'Срок', text: '30 дек.' },
        ],
        many: true,
      },
    },
    case: {
      label: 'Задача приложения',
      description: 'Строку даёт карточка.',
      payload: {
        ...SAMPLE_NOTICE,
        personId: SAMPLE_IDS.ivan,
        kind: 'sample.case',
        key: '1',
        refs: {},
      },
      data: {
        line: 'Задача приложения',
        facts: [],
        many: false,
        case: SAMPLE_CASE,
      },
    },
  },
});
