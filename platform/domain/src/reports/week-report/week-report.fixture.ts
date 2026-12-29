import { expectOk } from 'dmg-core/testing';
import {
  GOAL,
  POLIS,
  REPORT,
  SCHOOL,
  T0,
  VERA,
} from '../report/report.fixture';
import { type CreateWeekReport, WeekReportAr } from './week-report.ar';

/** Неделя школы о Вере в её цели. */
export const aboutWeek = {
  ...{ uuid: REPORT, polisId: POLIS, goalId: GOAL, personId: VERA },
  ...{ from: '2027-01-04', to: '2027-01-10', text: 'Сдала макет' },
};

export const weekBySchool = (said: CreateWeekReport = aboutWeek) =>
  expectOk(WeekReportAr.create(said, SCHOOL, T0));
