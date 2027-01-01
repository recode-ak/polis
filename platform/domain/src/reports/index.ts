// API домена модуля reports для своего пакета реализации (включая контракт).

export { CompanyDayAr, CompanyDayArDef } from './company-day/company-day.ar';
export {
  DEFAULT_SUMMARY_TIME,
  dayAt,
  dayOfSummary,
  daysAfter,
  momentOfReport,
  type SummaryTime,
  type SummaryWindow,
} from './company-day/summary-time';
export {
  type AwaitedWeek,
  CompanyWeekAr,
  CompanyWeekArDef,
  type GatheredWeek,
} from './company-week/company-week.ar';
export { DEFAULT_WEEK_TIME, type WeekDays } from './company-week/week-days';
export * from './contract';
export { actingDeal } from './day-summary/acting-deal';
export {
  DaySummaryAr,
  DaySummaryArDef,
} from './day-summary/day-summary.ar';
export type { ComposedSummary } from './day-summary/day-summary.state';
export { type Draft, SummaryDay } from './day-summary/summary-day';
export {
  SUMMARY_INSTRUCTIONS,
  SUMMARY_LIMITS,
} from './day-summary/summary-instructions';
export {
  type DayRecord,
  isGeneral,
  type Place,
  type PlaceRef,
  PlaceTree,
  placeIdOf,
} from './day-summary/summary-place';
export { type DealSteps, type DealTask, stateAt } from './deeds/deal-state';
export type { PlaceDeeds, ProjectRow } from './deeds/deeds.state';
export {
  type DeedsOfPlace,
  type DeedsScope,
  type DeedsStanding,
  placeDeeds,
  type Told,
} from './deeds/place-deeds';
export { projectRowOf, rowHeadOf } from './deeds/project-row';
export { shortOf, shownDeeds, shownRow } from './deeds/shown-deeds';
export { PolisPeople } from './report/polis-people';
export { type CreateReport, ReportAr, ReportArDef } from './report/report.ar';
export type { ReportPlace, WritingPlace } from './report/report.rules';
export type { ReportEntry } from './report/report-entry';
export { type ActingMark, NearestMark } from './reporting-mark/nearest-mark';
export {
  ReportingMarkAr,
  ReportingMarkArDef,
} from './reporting-mark/reporting-mark.ar';
export {
  type CreateWeekReport,
  WeekReportAr,
  WeekReportArDef,
} from './week-report/week-report.ar';
export type { WeekPlace } from './week-report/week-report.rules';
export {
  briefOf,
  InsidePlaces,
  weekRows,
} from './week-report/week-rows';
export type { Week, WeekRow, WeekStory } from './week-report/week-view';
export type { EndingWeek } from './week-summary/ending-week';
export {
  type ComposedWeek,
  composeWeeks,
  type SentWeek,
} from './week-summary/summary-week';
export {
  type SummaryOfDay,
  weekBlockers,
} from './week-summary/week-blockers';
export { weekPeriod } from './week-summary/week-period';
export {
  type LiveBlocker,
  WeekSummaryAr,
  WeekSummaryArDef,
} from './week-summary/week-summary.ar';
export type { WeekBlocker } from './week-summary/week-summary.state';
// gen:exports
