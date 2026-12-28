import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListPersonReportsUcDef } from '@polis/domain/reports/contract';
import { CoreErrors, F } from 'dmg-core';
import { type AnyScreenDef, ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { PageFields, PageNumber } from '../../words/page';
import { SAMPLE_IDS } from '../../words/sample';
import { LEAVE, LEFT, NEXT, PREVIOUS } from '../../words/texts';
import { NewReportScreenDef } from '../new-report/new-report.screen';
import { ReportScreenDef } from '../report/report.screen';

/** «Сделано мной»: что человек записал сам. Отсюда и пишут новую запись. */
export const MyReportsScreenDef = ScreenDef.define({
  name: 'myReports',
  label: 'Сделано мной',
  description:
    'Записи, которые человек написал сам, в полисах, где приложение — хозяин: за последние 30 дней, новые выше. Поручений и работы с агентом здесь нет.',
  params: v.strictObject({ page: PageNumber }),
  reads: [ExternalListPersonReportsUcDef, ExternalListPolisesUcDef],
  data: v.object({
    ...PageFields,
    reports: v.pipe(
      v.array(
        v.object({
          reportId: F.uuid('записи'),
          day: F.day('День записи, ГГГГ-ММ-ДД'),
          label: v.pipe(v.string(), v.description('Что сделано')),
          line: v.pipe(v.string(), v.description('День, место и что сделано')),
        }),
      ),
      v.description('Записи этой страницы'),
    ),
  }),
  actions: {
    write: {
      label: 'Записать сделанное',
      description: 'Новая запись, пока что за сегодня.',
      to: (): readonly AnyScreenDef[] => [NewReportScreenDef],
    },
    open: {
      label: 'Открыть',
      description: 'Запись целиком.',
      input: v.object({ reportId: F.uuid('записи') }),
      row: { list: 'reports', key: 'reportId', label: 'label', line: 'line' },
      to: (): readonly AnyScreenDef[] => [ReportScreenDef],
    },
    previous: PREVIOUS,
    next: NEXT,
    leave: LEAVE,
  },
  exits: { left: LEFT },
  catches: [CoreErrors.SERVICE_UNAVAILABLE, CoreErrors.SERVICE_REFUSED],
  examples: {
    some: {
      label: 'Есть записи',
      description: 'Одна к цели, другую человек стёр.',
      params: {},
      data: {
        page: 0,
        last: 0,
        reports: [
          {
            reportId: SAMPLE_IDS.task,
            day: '2026-12-27',
            label: 'Починил кран',
            line: '27 дек. · Бюро · цель «Ремонт» — Починил кран',
          },
          {
            reportId: SAMPLE_IDS.polis,
            day: '2026-12-26',
            label: 'запись стёрта',
            line: '26 дек. · Бюро — запись стёрта',
          },
        ],
      },
    },
    empty: {
      label: 'Пусто',
      description: 'Записей за эти дни нет.',
      params: {},
      data: { page: 0, last: 0, reports: [] },
    },
  },
});
