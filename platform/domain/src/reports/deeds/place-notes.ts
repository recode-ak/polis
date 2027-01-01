import { ComparedName } from '@polis/kernel';
import {
  dayOfSummary,
  lastBoundary,
  nextBoundary,
  type SummaryTime,
} from '../company-day/summary-time';
import type { Blocker } from '../day-summary/day-summary.state';
import { openBlockers, rankedBlockers } from '../day-summary/summary-blockers';
import type { DayRecord } from '../day-summary/summary-place';
import type { DeedBlocker, DeedTopic } from './deeds.state';

/** Тема без регистра и лишних пробелов; без темы — тоже одна тема. */
const keyOf = ({ topic }: { readonly topic?: string | undefined }) =>
  topic === undefined ? undefined : new ComparedName(topic).key;

/** Записал человек; закрытая задача видна задачей, а не темой. */
const isNote = ({ app, kind }: DayRecord) => !app && kind !== 'task';

/**
 * Темы записанного на само место, поздние раньше; у каждой — последняя запись.
 * Рассказ приложения об ушедшей цели — тоже тема, её имя. Записи — по порядку.
 */
export function topicsOf(records: readonly DayRecord[]): DeedTopic[] {
  const notes = records.flatMap((record) => {
    if (record.gone !== undefined) return [{ ...record, topic: record.gone }];
    return isNote(record) ? [record] : [];
  });
  return [...Map.groupBy(notes, keyOf).values()]
    .flatMap((same) => {
      const last = same.at(-1);
      if (!last) return [];
      const { topic, text, at } = last;
      const people = [...new Set(same.flatMap((one) => one.personId ?? []))];
      return [
        {
          ...(topic !== undefined && { topic }),
          ...{ text, at, count: same.length },
          ...(people.length > 0 && { people }),
        },
      ];
    })
    .toSorted((a, b) => b.at - a.at);
}

/** Живые помехи записанного на само место: одна на тему, последняя. */
export function ownBlockers(records: readonly DayRecord[]): Blocker[] {
  const live = openBlockers(records.filter(({ app }) => !app)).filter(
    ({ maybeCleared }) => !maybeCleared,
  );
  return [...new Map(live.map((one) => [keyOf(one), one])).values()];
}

/**
 * Записи с начала последнего дня итога, когда сюда писал человек: к прежним
 * вопросам проекта той же темой не возвращаются, и ответа на них не видно.
 */
export function ofLastDay(
  records: readonly DayRecord[],
  time: SummaryTime,
): readonly DayRecord[] {
  const last = records.findLast(isNote);
  if (!last) return [];
  const from = lastBoundary(last.at, time);
  return records.filter(({ at }) => at >= from);
}

/** Последняя помеха внутри цели — под её именем: по нему сходится строка. */
export function liftedBlocker(
  goalId: string,
  blockers: readonly Blocker[],
): Blocker[] {
  const [last] = blockers.toSorted((a, b) => b.at - a.at);
  return last ? [{ ...last, goalId }] : [];
}

/** По порядку показа, и у каждой — день итога, в который о ней сказали. */
export const shownAs = (
  blockers: readonly Blocker[],
  time: SummaryTime,
): DeedBlocker[] =>
  rankedBlockers(blockers).map(({ polisId, goalId, topic, text, at }) => ({
    polisId,
    ...(goalId && { goalId }),
    ...(topic !== undefined && { topic }),
    ...{ text, day: dayOfSummary(nextBoundary(at, time), time) },
  }));
