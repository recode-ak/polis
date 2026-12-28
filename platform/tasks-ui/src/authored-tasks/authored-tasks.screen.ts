import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListAuthoredTasksUcDef } from '@polis/domain/projects/contract';
import { CoreErrors, F } from 'dmg-core';
import { type AnyScreenDef, ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { NewTaskScreenDef } from '../new-task/new-task.screen';
import { TaskScreenDef } from '../task/task.screen';
import { PageFields, PageNumber } from '../words/page';
import { SAMPLE_IDS } from '../words/sample';
import { LEAVE, LEFT, NEXT, PREVIOUS } from '../words/texts';

const count = (about: string) =>
  v.pipe(v.number(), v.integer(), v.minValue(0), v.description(about));

/** «Я поручил»: что поручено другим и что с этим стало. */
export const AuthoredTasksScreenDef = ScreenDef.define({
  name: 'authoredTasks',
  label: 'Я поручил',
  description:
    'Поручения человека в полисах, где приложение — хозяин: открытые и закрытые, с исходом.',
  params: v.strictObject({ page: PageNumber }),
  reads: [ExternalListAuthoredTasksUcDef, ExternalListPolisesUcDef],
  data: v.object({
    opened: count('Сколько открыто'),
    closed: count('Сколько закрыто'),
    ...PageFields,
    tasks: v.pipe(
      v.array(
        v.object({
          taskId: F.uuid('задачи'),
          label: v.pipe(v.string(), v.description('Что поручено')),
          line: v.pipe(v.string(), v.description('Что поручено и что стало')),
        }),
      ),
      v.description('Поручения этой страницы'),
    ),
  }),
  actions: {
    open: {
      label: 'Открыть',
      description: 'Поручение целиком.',
      input: v.object({ taskId: F.uuid('задачи') }),
      row: { list: 'tasks', key: 'taskId', label: 'label', line: 'line' },
      to: (): readonly AnyScreenDef[] => [TaskScreenDef],
    },
    previous: PREVIOUS,
    next: NEXT,
    give: {
      label: 'Поставить задачу',
      description: 'Поручить новое дело.',
      to: (): readonly AnyScreenDef[] => [NewTaskScreenDef],
    },
    leave: LEAVE,
  },
  exits: { left: LEFT },
  catches: [CoreErrors.SERVICE_UNAVAILABLE, CoreErrors.SERVICE_REFUSED],
  examples: {
    some: {
      label: 'Есть поручения',
      description: 'Одно открыто, одно закрыто.',
      params: {},
      data: {
        opened: 1,
        closed: 1,
        page: 0,
        last: 0,
        tasks: [
          {
            taskId: SAMPLE_IDS.task,
            label: 'Позвонить нотариусу',
            line: 'Позвонить нотариусу — делает Иван, до 30 дек.',
          },
          {
            taskId: SAMPLE_IDS.polis,
            label: 'Вывезти мусор',
            line: 'Вывезти мусор — отказались: «нет машины»',
          },
        ],
      },
    },
    empty: {
      label: 'Пусто',
      description: 'Человек ничего не поручал.',
      params: {},
      data: { opened: 0, closed: 0, page: 0, last: 0, tasks: [] },
    },
  },
});
