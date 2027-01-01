import type { DaySummaryAr, SummaryOfDay } from '@polis/domain/reports';

/** Итог дня — материал прежней недели; он из дел — помехи в них самих. */
export const summaryOfDay = (ar: DaySummaryAr): SummaryOfDay => {
  const { words, made, entered } = ar.composed();
  const { blockers = [] } = words ?? {};
  const about = { id: ar.uuid, ...ar.place, day: ar.day, to: ar.to };
  return { ...about, made, blockers, entered };
};
