import { ComparedName } from '@polis/kernel';
import type { Blocker } from './day-summary.state';
import { type DayRecord, type PlaceRef, placeIdOf } from './summary-place';
import { itemsOf } from './summary-text';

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

/** О чём спросили модель: помехи «П1», «П2»… и доказательства под своей буквой. */
type Numbered<B, P> = {
  readonly blockers: readonly B[];
  /** Сколько первых помех ей показали. */
  readonly asked: number;
  readonly proofs: readonly P[];
};
type Clearing<B, P> = Numbered<B, P> & {
  readonly sign: string;
  /** Помеха с пометкой; доказательство для неё не годится — ничего. */
  readonly cleared: (blocker: B, by: P) => B | undefined;
};

/**
 * Помехи без повторов. Модель называет номера, решает код: доказательство
 * помеху не прячет, а помечает «возможно, снята», если для неё годится.
 * Повторы — одна помеха: видна последняя из живых, а живых нет — последняя.
 * Неверный номер ничего не меняет.
 */
export function withoutRepeats<B extends Shown, P>(
  drop: unknown,
  { blockers, asked, proofs, sign, cleared }: Clearing<B, P>,
): B[] {
  const number = (said: unknown, sign: string, count: number) => {
    const [, letter, digits] = String(said).match(/^(\p{L})(\d+)$/u) ?? [];
    const at = letter === sign ? Number(digits) - 1 : -1;
    return at >= 0 && at < count ? at : undefined;
  };
  // Помеха → главная среди повторов; кольца не выйдет: сливаем группы целиком.
  const group = blockers.map((_, i) => i);
  const closed: { readonly of: number; readonly by: P }[] = [];
  for (const { blocker, by } of itemsOf(drop)) {
    const of = number(blocker, 'П', asked);
    const same = number(by, 'П', asked);
    const proof = proofs[number(by, sign, proofs.length) ?? -1];
    if (of === undefined) continue;
    if (proof) closed.push({ of, by: proof });
    if (same === undefined) continue;
    const [from, to] = [group[of], group[same]];
    group.forEach((g, i) => {
      if (g === from && to !== undefined) group[i] = to;
    });
  }
  // Сняли одну из повторов — помечены и другие, для кого доказательство годится.
  const marked = blockers.map((blocker, i): B => {
    for (const { of, by } of closed) {
      const found = group[of] === group[i] && cleared(blocker, by);
      if (found) return found;
    }
    return blocker;
  });
  const lateLiveFirst = (a: B, b: B) =>
    Number(!!a.maybeCleared) - Number(!!b.maybeCleared) || b.at - a.at;
  const groups = Map.groupBy(marked, (_, i) => group[i]).values();
  return rankedBlockers(
    [...groups].flatMap((same) => same.toSorted(lateLiveFirst).slice(0, 1)),
  );
}

/**
 * То же за день. Запись «З1», «З2»… помечает лишь помеху своего дела,
 * записанную раньше, и сменяет прежнюю пометку, по теме или снизу: модель
 * читала смысл.
 */
export const judgedBlockers = (
  drop: unknown,
  about: Numbered<Blocker, DayRecord>,
): Blocker[] =>
  withoutRepeats(drop, {
    ...{ ...about, sign: 'З' },
    cleared: (blocker, by) =>
      placeIdOf(by) === placeIdOf(blocker) && by.at > blocker.at
        ? { ...blocker, maybeCleared: { kind: by.kind, id: by.id } }
        : undefined,
  });
