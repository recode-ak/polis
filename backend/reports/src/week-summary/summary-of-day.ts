import type { DaySummaryAr, SummaryOfDay } from '@polis/domain/reports';

/** Собранный итог дня — материал недели. */
export const summaryOfDay = (ar: DaySummaryAr): SummaryOfDay => {
  const { text, made, blockers, entered } = ar.composed();
  const about = { id: ar.uuid, ...ar.place, day: ar.day, to: ar.to };
  return { ...about, text, made, blockers, entered };
};
