import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ExternalEraseReportUcDef,
  ExternalListPersonReportsUcDef,
  ExternalReviseReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
import { CoreErrors, F } from 'dmg-core';
import { type AnyScreenDef, ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { SAMPLE_IDS } from '../../words/sample';
import { LATE } from '../../words/task-refusals';
import { LEAVE, LEFT } from '../../words/texts';
import { MyReportsScreenDef } from '../my-reports/my-reports.screen';
import { ReportField } from '../words/report-field';
import { REPORT_LATE } from '../words/report-refusals';

const text = (about: string) => v.pipe(v.string(), v.description(about));

/** Одна своя запись: исправить слова или стереть. */
export const ReportScreenDef = ScreenDef.define({
  name: 'report',
  label: 'Запись',
  description: 'Что человек записал о сделанном: за какой день, где и что.',
  params: v.strictObject({
    reportId: F.uuid('записи'),
    day: v.pipe(
      F.day('За какой день'),
      v.description('День записи, ГГГГ-ММ-ДД: одной записи операции не отдают'),
    ),
  }),
  reads: [ExternalListPersonReportsUcDef, ExternalListPolisesUcDef],
  data: v.object({
    when: text('За какой день, словами'),
    where: text('Полис и цель словами'),
    words: v.pipe(
      v.optional(text('Что сделано')),
      v.description('Что сделано; нет — запись стёрта'),
    ),
  }),
  actions: {
    revise: {
      label: 'Исправить текст',
      description: 'Написать иначе, прежние слова остаются в polis.',
      uc: ExternalReviseReportUcDef,
      fields: [
        {
          name: 'text',
          meaning: {
            label: 'Что сделано',
            hint: 'Пришли запись целиком: она заменит прежнюю, но и прежнюю можно будет прочесть. Попало личное — сотри запись',
          },
          schema: ReportField,
        },
      ],
    },
    erase: {
      label: 'Стереть',
      description: 'Убрать слова, и прежние тоже; след остаётся.',
      uc: ExternalEraseReportUcDef,
      confirm: {
        label: 'Стереть запись?',
        description:
          'Текст не вернуть, и прежний тоже. Останется след: за какой день, где и что запись стёрта. В собранном итоге дня пересказ останется',
      },
    },
    list: {
      label: 'К записям',
      description: 'Все свои записи.',
      to: (): readonly AnyScreenDef[] => [MyReportsScreenDef],
      // «Назад» после «Записано.» вело бы в форму с тем же id: вторую запись
      // из неё не сделать.
      back: true,
    },
    leave: LEAVE,
  },
  exits: { left: LEFT },
  notes: {
    erased: {
      label: REPORT_LATE.erased,
      description: 'Стёрта в другом окне; экран свежий.',
    },
    same: {
      label: REPORT_LATE.same,
      description: 'Прислан тот же текст, или прошлая правка прошла.',
    },
    notYours: {
      label: REPORT_LATE.notYours,
      description: 'Записал её кто-то другой.',
    },
    recorded: {
      label: LATE.recorded,
      description:
        'Ответ потерялся, человек изменил текст; на экране записанный.',
    },
    running: {
      label: LATE.running,
      description: 'Первая попытка с тем же текстом ещё не закончилась.',
    },
    lost: {
      label: REPORT_LATE.lost,
      description: 'polis не ответил на стирание: прошло ли, неизвестно.',
    },
  },
  // `NOT_SUMMARY`, `NO_MINUTES` и `OVER_DAY` нет: ни строк о людях, ни минут форма не шлёт.
  // `SERVICE_REFUSED` — тоже: форма с написанным остаётся, `words/unread.ts`.
  catches: [
    ReportErrors.NOT_FOUND,
    ReportErrors.ERASED,
    ReportErrors.NOTHING_CHANGED,
    CoreErrors.ACCESS_DENIED,
    CoreErrors.REQUEST_CONFLICT,
    // Повтор безвреден: написанное остаётся на форме. Стирание возвращает на
    // запись, с заметкой `lost`.
    { error: CoreErrors.SERVICE_UNAVAILABLE, form: true },
  ],
  examples: {
    some: {
      label: 'Запись',
      description: 'Сделано к цели.',
      params: { reportId: SAMPLE_IDS.task, day: '2026-12-27' },
      data: {
        when: 'сегодня, 27 дек.',
        where: 'Бюро · цель «Ремонт»',
        words: 'Починил кран на кухне, больше не течёт.',
      },
    },
    erased: {
      label: 'Стёрта',
      description: 'Остался только след.',
      params: { reportId: SAMPLE_IDS.task, day: '2026-12-26' },
      data: { when: 'вчера, 26 дек.', where: 'Бюро' },
    },
  },
});
