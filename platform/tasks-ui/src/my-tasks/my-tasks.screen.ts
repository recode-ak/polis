import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListPersonTasksUcDef } from '@polis/domain/projects/contract';
import { CoreErrors, F } from 'dmg-core';
import { type AnyScreenDef, PlugShow, ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { AuthoredTasksScreenDef } from '../authored-tasks/authored-tasks.screen';
import { NewTaskScreenDef } from '../new-task/new-task.screen';
import { TaskScreenDef } from '../task/task.screen';
import { TaskKindSocketDef } from '../task-kind.socket';
import { TaskFactsVo, TaskFactVo } from '../words/fact';
import { PageNumber } from '../words/page';
import { SAMPLE_CASE, SAMPLE_FACTS, SAMPLE_IDS } from '../words/sample';
import { LEAVE, LEFT, NEXT, PREVIOUS } from '../words/texts';

const count = (about: string) =>
  v.pipe(v.number(), v.integer(), v.minValue(0), v.description(about));

const waits = v.pipe(TaskFactVo, v.description('С какого дня ждёт'));

const CaseCard = v.object({
  kind: v.literal('case'),
  waits,
  case: v.pipe(
    PlugShow.schema(TaskKindSocketDef),
    v.description('Показ карточки приложения'),
  ),
});

const PlainCard = v.object({
  kind: v.literal('plain'),
  waits,
  text: v.pipe(v.string(), v.description('Что сделать')),
  facts: TaskFactsVo,
  errandId: v.pipe(
    v.optional(F.uuid('поручения')),
    v.description('Поручение, которое можно открыть; нет — задача приложения'),
  ),
  offered: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Поручение предложено списку, никто ещё не взял — можно взять; нет поля — делает он сам или это задача приложения',
    ),
  ),
});

const WAITS = { label: 'Ждёт', text: 'с 20 дек.' };

/** «На мне»: по одной; карточку вида приносит приложение. */
export const MyTasksScreenDef = ScreenDef.define({
  name: 'myTasks',
  label: 'На мне',
  description:
    'Что ждёт человека: задачи приложения и поручения в полисах, где оно хозяин.',
  params: v.strictObject({
    page: PageNumber,
    task: v.pipe(
      v.optional(F.uuid('задачи')),
      v.description(
        'Открыть на этой задаче; её уже нет — так и сказать, другую не показывать',
      ),
    ),
    kind: v.pipe(
      v.optional(v.string()),
      v.description('Открыть на задаче этого вида; нужен и `key`'),
    ),
    key: v.pipe(
      v.optional(v.string()),
      v.description('Ключ задачи этого вида'),
    ),
  }),
  reads: [ExternalListPersonTasksUcDef, ExternalListPolisesUcDef],
  data: v.object({
    total: count('Сколько задач в показе'),
    page: count('Номер показанной с нуля'),
    gone: v.pipe(
      v.boolean(),
      v.description('Задачи, на которую вела ссылка, уже нет'),
    ),
    more: v.pipe(v.boolean(), v.description('Есть и не вошедшие в показ')),
    card: v.pipe(
      v.optional(v.variant('kind', [CaseCard, PlainCard])),
      v.description('Задача; нет — ничего не ждёт'),
    ),
  }),
  sockets: [{ socket: TaskKindSocketDef, at: 'card.case' }],
  actions: {
    open: {
      label: 'Открыть',
      description: 'Поручение целиком и что с ним можно сделать.',
      to: (): readonly AnyScreenDef[] => [TaskScreenDef],
    },
    previous: { ...PREVIOUS, description: 'Предыдущая задача.' },
    next: { ...NEXT, description: 'Следующая задача.' },
    all: {
      label: 'На мне',
      description: 'Задачи по ссылке нет — к остальным.',
    },
    give: {
      label: 'Поставить задачу',
      description: 'Поручить новое дело.',
      to: (): readonly AnyScreenDef[] => [NewTaskScreenDef],
    },
    authored: {
      label: 'Я поручил',
      description: 'Что человек поручил другим.',
      to: (): readonly AnyScreenDef[] => [AuthoredTasksScreenDef],
    },
    leave: { ...LEAVE, back: true },
  },
  exits: { left: LEFT },
  catches: [CoreErrors.SERVICE_UNAVAILABLE, CoreErrors.SERVICE_REFUSED],
  examples: {
    case: {
      label: 'Карточка приложения',
      description: 'Вторая из трёх.',
      params: {},
      data: {
        total: 3,
        page: 1,
        gone: false,
        more: false,
        card: { kind: 'case', waits: WAITS, case: SAMPLE_CASE },
      },
    },
    errand: {
      label: 'Поручение',
      description: 'Задачу дал человек; список длинный.',
      params: {},
      data: {
        total: 20,
        page: 0,
        gone: false,
        more: true,
        card: {
          kind: 'plain',
          waits: WAITS,
          text: 'Позвонить нотариусу',
          facts: SAMPLE_FACTS,
          errandId: SAMPLE_IDS.task,
        },
      },
    },
    offered: {
      label: 'Можно взять',
      description: 'Поручение предложено списку, никто ещё не взял.',
      params: {},
      data: {
        total: 1,
        page: 0,
        gone: false,
        more: false,
        card: {
          kind: 'plain',
          waits: WAITS,
          text: 'Встретить курьера',
          facts: SAMPLE_FACTS,
          errandId: SAMPLE_IDS.task,
          offered: true,
        },
      },
    },
    gone: {
      label: 'Задачи уже нет',
      description: 'Открыта по ссылке, а её закрыли.',
      params: { task: SAMPLE_IDS.task },
      data: { total: 0, page: 0, gone: true, more: false },
    },
    empty: {
      label: 'Ничего не ждёт',
      description: 'Задач нет.',
      params: {},
      data: { total: 0, page: 0, gone: false, more: false },
    },
  },
});
