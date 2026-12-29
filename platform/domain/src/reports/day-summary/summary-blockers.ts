import { ComparedName } from '@polis/kernel';
import type { Blocker } from './day-summary.state';
import { type DayRecord, placeIdOf } from './summary-place';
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

/**
 * Порядок показа: живые раньше «возможно, снятых»; среди тех и других — сперва
 * по одной от каждого места, потом по второй; среди равных — поздняя. Так
 * шумное дело не вытеснит остальные, а поздняя помеха вернее дожила до конца
 * дня. Слово в слово об одной теме места — один раз.
 */
export function rankedBlockers(blockers: readonly Blocker[]): Blocker[] {
  const once = new Map<string, Blocker>();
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

const byTurns = (blockers: readonly Blocker[]): Blocker[] =>
  [...Map.groupBy(blockers, placeIdOf).values()]
    .flatMap((same) => same.map((blocker, turn) => ({ blocker, turn })))
    .sort((a, b) => a.turn - b.turn || b.blocker.at - a.blocker.at)
    .map(({ blocker }) => blocker);

/** О чём спросили модель: помехи «П1», «П2»… и записи «З1», «З2»… */
type Numbered = {
  readonly blockers: readonly Blocker[];
  /** Сколько первых помех ей показали. */
  readonly asked: number;
  readonly proofs: readonly DayRecord[];
};

/**
 * Помехи без повторов. Модель называет номера, решает код. Запись помеху не
 * прячет, а помечает «возможно, снята» — и лишь помеху своего дела, записанную
 * раньше. Прежнюю пометку, по теме или снизу, её запись сменяет: модель читала
 * смысл. Повторы — одна помеха: видна последняя из живых, а живых нет —
 * последняя. Неверный номер ничего не меняет.
 */
export function judgedBlockers(
  drop: unknown,
  { blockers, asked, proofs }: Numbered,
): Blocker[] {
  const number = (said: unknown, sign: string, count: number) => {
    const [, digits] = String(said).match(/^([ПЗ]\d+)$/u) ?? [];
    const at = digits?.startsWith(sign) ? Number(digits.slice(1)) - 1 : -1;
    return at >= 0 && at < count ? at : undefined;
  };
  // Помеха → главная среди повторов; кольца не выйдет: сливаем группы целиком.
  const group = blockers.map((_, i) => i);
  const closed: { readonly of: number; readonly by: DayRecord }[] = [];
  for (const { blocker, by } of itemsOf(drop)) {
    const of = number(blocker, 'П', asked);
    const same = number(by, 'П', asked);
    const proof = proofs[number(by, 'З', proofs.length) ?? -1];
    if (of === undefined) continue;
    if (proof) closed.push({ of, by: proof });
    if (same === undefined) continue;
    const [from, to] = [group[of], group[same]];
    group.forEach((g, i) => {
      if (g === from && to !== undefined) group[i] = to;
    });
  }
  // Сняли одну из повторов — помечены и другие, для кого эта запись годится.
  const marked = blockers.map((blocker, i): Blocker => {
    const proof = closed.find(
      ({ of, by }) =>
        group[of] === group[i] &&
        placeIdOf(by) === placeIdOf(blocker) &&
        by.at > blocker.at,
    )?.by;
    if (!proof) return blocker;
    const { kind, id } = proof;
    return { ...blocker, maybeCleared: { kind, id } };
  });
  const lateLiveFirst = (a: Blocker, b: Blocker) =>
    Number(!!a.maybeCleared) - Number(!!b.maybeCleared) || b.at - a.at;
  const groups = Map.groupBy(marked, (_, i) => group[i]).values();
  return rankedBlockers(
    [...groups].flatMap((same) => same.toSorted(lateLiveFirst).slice(0, 1)),
  );
}
