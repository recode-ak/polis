import type { EntryRef } from '../day-summary/day-summary.state';
import {
  type Place,
  type PlaceRef,
  PlaceTree,
  placeIdOf,
} from '../day-summary/summary-place';
import type { PlaceDeeds } from '../deeds/deeds.state';
import {
  type DeedsStanding,
  placeDeeds,
  type Told,
} from '../deeds/place-deeds';

/** Неделя, присланная приложением; слов нет — стёрта, назван человек — о нём. */
export type SentWeek = PlaceRef & {
  /** Когда прислали: о месте их бывает несколько, в строке — поздняя. */
  readonly at: number;
  readonly personId?: string | undefined;
  readonly text?: string | undefined;
};

/** Отчёт места за неделю, каким его составили. */
export type ComposedWeek = {
  readonly place: Place;
  readonly deeds: PlaceDeeds;
  /** Записи недели в нём и внутри. */
  readonly entered: readonly EntryRef[];
  /** Ничего не двигалось. */
  readonly quiet: boolean;
};

/** Всё, из чего складывают неделю компании. */
type Gathered = Omit<DeedsStanding, 'told' | 'scope'> & {
  readonly sent: readonly SentWeek[];
};

const isDeal = ({ kind }: Place) => kind === 'goal' || kind === 'project';

/**
 * Отчёты за неделю у проектов и целей, о которых не прислало приложение и на
 * которых нет метки. Компании и подразделению записи не положено: их строки
 * собирает чтение.
 */
export function composeWeeks({ sent, ...standing }: Gathered): ComposedWeek[] {
  const { places, records } = standing;
  const tree = new PlaceTree(places);
  const told = toldOf(sent, standing);
  const found = placeDeeds({ ...standing, told, scope: 'open' });
  return [...found.values()]
    .filter(({ place }) => isDeal(place))
    .map(({ place, deeds, moved }) => ({
      ...{ place, deeds, quiet: !moved },
      entered: records
        .filter((record) => tree.holds(place, record, false))
        .map(({ kind, id }) => ({ kind, id })),
    }));
}

/**
 * Общие недели о проектах и целях. О компании и подразделении — не здесь: целям
 * прямо в них такой рассказ своей недели не заменит.
 */
function toldOf(
  sent: readonly SentWeek[],
  { places, deals }: Pick<Gathered, 'places' | 'deals'>,
): ReadonlyMap<string, Told> {
  const ours = new Set(places.filter(isDeal).map(placeIdOf));
  const polisOf = new Map(
    deals.map(({ projectId, ownPolisId }) => [projectId, ownPolisId]),
  );
  return new Map(
    sent
      .toSorted((a, b) => a.at - b.at)
      .flatMap(({ text, personId, ...week }) => {
        // Цель стала проектом — неделя его.
        const id = polisOf.get(week.goalId ?? '') ?? placeIdOf(week);
        if (!text || personId || !ours.has(id)) return [];
        return [[id, { text, made: 'app', alone: true }] as const];
      }),
  );
}
