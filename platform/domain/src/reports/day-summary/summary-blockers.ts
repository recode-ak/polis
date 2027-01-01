import { ComparedName } from '@polis/kernel';
import type { Blocker } from './day-summary.state';
import { type DayRecord, type PlaceRef, placeIdOf } from './summary-place';

/**
 * Помехи записей, по порядку. По той же теме позже записали без помехи —
 * «возможно, снята», а не спрятана: запись бывает и не о ней. Повторили ту же
 * слово в слово — остаётся последняя.
 */
export const openBlockers = (records: readonly DayRecord[]): Blocker[] =>
  records.flatMap((record, i) => {
    const { polisId, goalId, topic, blocker: text, at } = record;
    if (!text) return [];
    const name = topic === undefined ? undefined : new ComparedName(topic);
    const later = records
      .slice(i + 1)
      .filter(
        (r) =>
          placeIdOf(r) === placeIdOf(record) && name?.isSame(r.topic ?? ''),
      );
    if (later.some(({ blocker }) => blocker === text)) return [];
    const quiet = later.findLast(({ blocker }) => !blocker);
    const by = quiet && { kind: quiet.kind, id: quiet.id };
    return [
      { polisId, goalId, topic, text, at, ...(by && { maybeCleared: by }) },
    ];
  });

/** Помеха дня или недели: чем её пометили, порядку всё равно. */
type Shown = PlaceRef &
  Pick<Blocker, 'topic' | 'text' | 'at'> & {
    readonly maybeCleared?: object | undefined;
  };

/**
 * Порядок показа: живые раньше «возможно, снятых»; среди тех и других — сперва
 * по одной от каждого места, потом по второй; среди равных — поздняя. Так
 * шумное дело не вытеснит остальные, а поздняя помеха вернее дожила до конца
 * дня. Слово в слово об одной теме места — один раз.
 */
export function rankedBlockers<B extends Shown>(blockers: readonly B[]): B[] {
  const once = new Map<string, B>();
  for (const b of blockers.toSorted((a, b) => b.at - a.at)) {
    const key = JSON.stringify([placeIdOf(b), b.topic, b.text]);
    if (!once.has(key)) once.set(key, b);
  }
  const all = [...once.values()];
  return [
    ...byTurns(all.filter((b) => !b.maybeCleared)),
    ...byTurns(all.filter((b) => b.maybeCleared)),
  ];
}

const byTurns = <B extends Shown>(blockers: readonly B[]): B[] =>
  [...Map.groupBy(blockers, placeIdOf).values()]
    .flatMap((same) => same.map((blocker, turn) => ({ blocker, turn })))
    .sort((a, b) => a.turn - b.turn || b.blocker.at - a.blocker.at)
    .map(({ blocker }) => blocker);

/** Сколько помех видно; остальные — числом, а хранятся все. */
const SHOWN = { goal: 20, above: 5 };

/** Для показа: у цели — двадцать, у полиса — пять, остальные числом. */
export function shownBlockers<B>(
  all: readonly B[],
  goalId: string | undefined,
): { readonly blockers: B[]; readonly moreBlockers: number | undefined } {
  const blockers = all.slice(0, goalId ? SHOWN.goal : SHOWN.above);
  const more = all.length - blockers.length;
  return { blockers, moreBlockers: more > 0 ? more : undefined };
}
