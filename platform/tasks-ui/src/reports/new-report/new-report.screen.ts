import {
  ExternalGetPolisUcDef,
  ExternalListPersonParticipationsUcDef,
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalListProjectsUcDef,
  ProjectErrors,
} from '@polis/domain/projects/contract';
import {
  ExternalWriteReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
import { CoreErrors, F } from 'dmg-core';
import { type AnyScreenDef, ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { PageFields, PageNumber } from '../../words/page';
import { SAMPLE_IDS } from '../../words/sample';
import { LATE } from '../../words/task-refusals';
import { LEAVE, LEFT, NEXT, PREVIOUS } from '../../words/texts';
import { ReportScreenDef } from '../report/report.screen';
import { ReportField } from '../words/report-field';

const text = (about: string) => v.pipe(v.string(), v.description(about));
const flag = (about: string) => v.pipe(v.boolean(), v.description(about));

/**
 * Новая запись: где, за какой день, потом слова. Id записи и день рождаются в
 * «Сделано мной» и живут в адресе: повтор после обрыва второй записи не
 * заведёт, а полночь день не сдвинет.
 */
export const NewReportScreenDef = ScreenDef.define({
  name: 'newReport',
  label: 'Записать сделанное',
  description: 'Что человек сделал сам, без поручения: где, когда и что.',
  params: v.strictObject({
    reportId: F.uuid('будущей записи'),
    day: F.day('За какой день, ГГГГ-ММ-ДД'),
    polisId: v.pipe(
      v.optional(F.uuid('полиса')),
      v.description('Где сделано; нет — выбрать, а единственный — сразу'),
    ),
    placeId: v.pipe(
      v.optional(F.uuid('цели или самого полиса')),
      v.description(
        'К чему запись: цель, а id полиса — без цели; нет — выбрать, а целей нет — сразу без цели',
      ),
    ),
    page: PageNumber,
  }),
  reads: [
    ExternalListPolisesUcDef,
    ExternalGetPolisUcDef,
    ExternalListPersonParticipationsUcDef,
    ExternalListProjectsUcDef,
  ],
  data: v.object({
    polis: v.pipe(
      v.optional(
        v.object({ polisId: F.uuid('полиса'), name: text('Имя полиса') }),
      ),
      v.description('Где сделано; нет — ещё не выбран'),
    ),
    place: v.pipe(
      v.optional(
        v.object({
          goalId: v.pipe(
            v.optional(F.uuid('цели')),
            v.description('Цель; нет — запись к самому полису'),
          ),
          name: text('Полис и цель словами'),
        }),
      ),
      v.description('Место выбрано до конца; нет — ещё выбирают'),
    ),
    places: v.pipe(
      v.array(
        v.object({
          placeId: F.uuid('полиса или цели'),
          name: text('Имя полиса или цели; «Без цели» — сам полис'),
        }),
      ),
      v.description('Из чего выбрать на этой странице; выбрано — пусто'),
    ),
    when: text('За какой день, словами'),
    early: flag('Этот день у человека ещё не наступил'),
    unlisted: flag('День давний: в «Сделано мной» записи не будет'),
    days: v.pipe(
      v.array(
        v.object({
          day: F.day('День, ГГГГ-ММ-ДД'),
          label: text('День словами'),
          chosen: flag('Запись за этот день'),
        }),
      ),
      v.description('Сегодня и вчера; место ещё не выбрано — пусто'),
    ),
    ...PageFields,
  }),
  actions: {
    pickPlace: {
      label: 'Выбрать',
      description: 'Где сделано: полис, а потом цель в нём.',
      input: v.object({ placeId: F.uuid('полиса или цели') }),
      row: { list: 'places', key: 'placeId', label: 'name' },
    },
    previous: PREVIOUS,
    next: NEXT,
    pickDay: {
      label: 'Когда',
      description: 'Сегодня или вчера.',
      input: v.object({ day: F.day('День, ГГГГ-ММ-ДД') }),
      row: { list: 'days', key: 'day', label: 'label', chosen: 'chosen' },
    },
    otherDay: {
      label: 'Другой день',
      description: 'Любой прошедший день.',
      input: v.object({
        day: F.day('За какой день', {
          label: 'За какой день',
          hint: 'Сегодня или раньше, например 20.12.2026',
        }),
      }),
    },
    otherPlace: {
      label: 'Другое место',
      description: 'Выбрать полис и цель заново.',
    },
    write: {
      label: 'Записать',
      description: 'Написать, что сделано, и отправить.',
      uc: ExternalWriteReportUcDef,
      fields: [
        {
          name: 'text',
          meaning: {
            label: 'Что сделано',
            hint: 'Напиши, что сделано и какой результат. Запись увидят все',
          },
          schema: ReportField,
        },
      ],
      to: (): readonly AnyScreenDef[] => [ReportScreenDef],
    },
    leave: LEAVE,
  },
  exits: { left: LEFT },
  notes: {
    future: {
      label: 'Этот день ещё не наступил, день прежний.',
      description: 'Человек назвал завтра или позже; день не сменился.',
    },
    written: {
      label: 'Записано.',
      description: 'Новая запись есть, открыта она сама.',
    },
    recorded: {
      label: LATE.recorded,
      description:
        'Ответ потерялся, человек изменил написанное; открыта сама запись.',
    },
    running: {
      label: LATE.running,
      description: 'Первая попытка ещё не закончилась; id записи прежний.',
    },
  },
  // Написанное остаётся на форме; уводит с неё только занятый ключ отправки.
  // `SERVICE_REFUSED` здесь нет: чтение говорит своей ошибкой, `words/unread.ts`.
  catches: [
    { error: ReportErrors.ID_TAKEN, form: true },
    { error: ReportErrors.ERASED, form: true },
    { error: ReportErrors.GOAL_ELSEWHERE, form: true },
    { error: ReportErrors.DAY_LATE, form: true },
    { error: ProjectErrors.NOT_FOUND, form: true },
    { error: ProjectErrors.HAS_OWN_POLIS, form: true },
    { error: PolisErrors.OWNER_APP_OTHER, form: true },
    { error: PolisErrors.NOT_FOUND, form: true },
    { error: CoreErrors.ACCESS_DENIED, form: true },
    { error: CoreErrors.SERVICE_UNAVAILABLE, form: true },
    CoreErrors.REQUEST_CONFLICT,
  ],
  examples: {
    where: {
      label: 'Где',
      description: 'Полис выбран, в нём есть цель.',
      params: {
        reportId: SAMPLE_IDS.task,
        day: '2026-12-27',
        polisId: SAMPLE_IDS.polis,
      },
      data: {
        polis: { polisId: SAMPLE_IDS.polis, name: 'Бюро' },
        places: [
          { placeId: SAMPLE_IDS.polis, name: 'Без цели' },
          { placeId: SAMPLE_IDS.task, name: 'Ремонт' },
        ],
        when: 'сегодня, 27 дек.',
        early: false,
        unlisted: false,
        days: [],
        page: 0,
        last: 0,
      },
    },
    ready: {
      label: 'Когда и что',
      description: 'Место выбрано, день — сегодня.',
      params: {
        reportId: SAMPLE_IDS.task,
        day: '2026-12-27',
        polisId: SAMPLE_IDS.polis,
        placeId: SAMPLE_IDS.task,
      },
      data: {
        polis: { polisId: SAMPLE_IDS.polis, name: 'Бюро' },
        place: { goalId: SAMPLE_IDS.task, name: 'Бюро · цель «Ремонт»' },
        places: [],
        when: 'сегодня, 27 дек.',
        early: false,
        unlisted: false,
        days: [
          { day: '2026-12-27', label: 'Сегодня, 27 дек.', chosen: true },
          { day: '2026-12-26', label: 'Вчера, 26 дек.', chosen: false },
        ],
        page: 0,
        last: 0,
      },
    },
    nowhere: {
      label: 'Негде',
      description: 'Человек нигде не состоит и не участвует.',
      params: { reportId: SAMPLE_IDS.task, day: '2026-12-27' },
      data: {
        places: [],
        when: 'сегодня, 27 дек.',
        early: false,
        unlisted: false,
        days: [],
        page: 0,
        last: 0,
      },
    },
  },
});
