import { expectOk, testUuid } from 'dmg-core/testing';
import { type CreateReport, ReportAr } from './report.ar';

export const REPORT = testUuid('report');
export const POLIS = testUuid('polis');
export const GOAL = testUuid('goal');
export const [ANNA, VERA, OLEG] = [
  testUuid('anna'),
  testUuid('vera'),
  testUuid('oleg'),
] as const;
export const SCHOOL = { app: 'open-school' } as const;
export const [T0, T1, T2, T3] = [10, 11, 12, 13].map((day) =>
  Date.UTC(2027, 0, day, 9),
) as [number, number, number, number];

/** Отчёт школы о Вере в её цели. */
export const about = {
  ...{ uuid: REPORT, polisId: POLIS, goalId: GOAL, day: '2027-01-09' },
  ...{ personId: VERA, text: 'Сдала макет' },
};
/** Общий отчёт школы: строки о людях. */
export const summary = {
  ...{ uuid: REPORT, polisId: POLIS, day: '2027-01-09', text: 'Поток' },
  people: [
    { personId: VERA, text: 'Макет' },
    { personId: OLEG, text: 'Вёрстка' },
  ],
};

export const bySchool = (said: CreateReport = about): ReportAr =>
  expectOk(ReportAr.create(said, SCHOOL, T0));
