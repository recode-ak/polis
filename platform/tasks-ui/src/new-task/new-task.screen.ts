import {
  ExternalGetParticipantsUcDef,
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalCreateTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, F } from 'dmg-core';
import { type AnyScreenDef, ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { TaskScreenDef } from '../task/task.screen';
import { PageFields, PageNumber } from '../words/page';
import { SAMPLE_IDS } from '../words/sample';
import { LATE } from '../words/task-refusals';
import { LEAVE, LEFT, NEXT, PREVIOUS } from '../words/texts';

const PolisRow = v.object({
  polisId: F.uuid('полиса'),
  name: v.pipe(v.string(), v.description('Имя полиса')),
});

const PersonRow = v.object({
  personId: F.uuid('человека'),
  name: v.pipe(v.string(), v.description('Имя; сам человек — «Ты»')),
  chosen: v.pipe(v.boolean(), v.description('Отмечен')),
});

/**
 * Новое поручение: где, кому, потом слова и срок. Id задачи рождается с
 * отметкой и живёт в адресе: повтор после обрыва второй задачи не заведёт, а
 * новая отметка — уже другая задача.
 */
export const NewTaskScreenDef = ScreenDef.define({
  name: 'newTask',
  label: 'Поставить задачу',
  description: 'Поручить одному или предложить нескольким.',
  params: v.strictObject({
    polisId: v.pipe(
      v.optional(F.uuid('полиса')),
      v.description('Где поставить; нет — выбрать, а единственный — сразу'),
    ),
    people: v.pipe(
      v.optional(v.array(F.uuid('человека'))),
      v.description('Кто отмечен; нет — никто'),
    ),
    taskId: v.pipe(
      v.optional(F.uuid('новой задачи')),
      v.description('Id будущей задачи; нет — ещё никого не отмечали'),
    ),
    page: PageNumber,
  }),
  reads: [
    ExternalListPolisesUcDef,
    ExternalGetPolisUcDef,
    ExternalGetParticipantsUcDef,
  ],
  data: v.object({
    polis: v.pipe(
      v.optional(PolisRow),
      v.description('Где ставим; нет — ещё не выбран'),
    ),
    polises: v.pipe(
      v.array(PolisRow),
      v.description('Откуда выбрать; полис уже есть — пусто'),
    ),
    people: v.pipe(v.array(PersonRow), v.description('Люди этой страницы')),
    chosen: v.pipe(
      v.array(PersonRow),
      v.description('Все отмеченные, и с других страниц'),
    ),
    ...PageFields,
  }),
  actions: {
    pickPolis: {
      label: 'Выбрать',
      description: 'Где поставить задачу.',
      input: v.object({ polisId: F.uuid('полиса') }),
      row: { list: 'polises', key: 'polisId', label: 'name' },
    },
    pickPerson: {
      label: 'Отметить',
      description: 'Отметить человека или снять отметку.',
      input: v.object({ personId: F.uuid('человека') }),
      row: {
        list: 'people',
        key: 'personId',
        label: 'name',
        many: true,
        chosen: 'chosen',
      },
    },
    previous: PREVIOUS,
    next: NEXT,
    give: {
      label: 'Поставить',
      description: 'Написать, что сделать, и поставить задачу.',
      uc: ExternalCreateTaskUcDef,
      fields: [
        {
          name: 'text',
          meaning: { label: 'Что сделать', hint: 'Одной-двумя фразами' },
        },
        {
          name: 'due',
          meaning: {
            label: 'Срок',
            hint: 'К какому дню. Срока нет — нажми «След.»',
          },
        },
      ],
      to: (): readonly AnyScreenDef[] => [TaskScreenDef],
    },
    leave: LEAVE,
  },
  exits: { left: LEFT },
  notes: {
    given: {
      label: 'Задача поставлена.',
      description: 'Новое поручение записано.',
    },
    recorded: {
      label: LATE.recorded,
      description:
        'Ответ потерялся, человек изменил написанное; открыта сама задача.',
    },
    running: {
      label: LATE.running,
      description: 'Первая попытка ещё не закончилась; id задачи прежний.',
    },
  },
  // Цели здесь не назвать, поэтому отказов о ней не бывает.
  // Написанное остаётся на форме; уводит с неё только занятый ключ отправки.
  // `SERVICE_REFUSED` здесь нет: чтение говорит своей ошибкой, `words/unread.ts`.
  catches: [
    { error: TaskErrors.ID_TAKEN, form: true },
    { error: TaskErrors.PERSON_NOT_HERE, form: true },
    { error: TaskErrors.PEOPLE_ABSENT, form: true },
    { error: PolisErrors.OWNER_APP_OTHER, form: true },
    { error: PolisErrors.CLOSED, form: true },
    { error: PolisErrors.NOT_FOUND, form: true },
    { error: CoreErrors.ACCESS_DENIED, form: true },
    { error: CoreErrors.SERVICE_UNAVAILABLE, form: true },
    CoreErrors.REQUEST_CONFLICT,
  ],
  examples: {
    where: {
      label: 'Где',
      description: 'Человек состоит в двух местах.',
      params: {},
      data: {
        polises: [
          { polisId: SAMPLE_IDS.polis, name: 'Бюро' },
          { polisId: SAMPLE_IDS.task, name: 'Ремонт' },
        ],
        people: [],
        chosen: [],
        page: 0,
        last: 0,
      },
    },
    whom: {
      label: 'Кому',
      description: 'Отмечен один.',
      params: {
        polisId: SAMPLE_IDS.polis,
        people: [SAMPLE_IDS.ivan],
        taskId: SAMPLE_IDS.task,
      },
      data: {
        polis: { polisId: SAMPLE_IDS.polis, name: 'Бюро' },
        polises: [],
        people: [
          { personId: SAMPLE_IDS.vera, name: 'Вера', chosen: false },
          { personId: SAMPLE_IDS.ivan, name: 'Иван', chosen: true },
        ],
        chosen: [{ personId: SAMPLE_IDS.ivan, name: 'Иван', chosen: true }],
        page: 0,
        last: 0,
      },
    },
    nowhere: {
      label: 'Негде',
      description: 'Человек нигде не состоит.',
      params: {},
      data: { polises: [], people: [], chosen: [], page: 0, last: 0 },
    },
  },
});
