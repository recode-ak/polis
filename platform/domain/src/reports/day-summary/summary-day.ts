import { dealsAt, namedStateAt } from '../deeds/deal-state';
import {
  CountedPlaces,
  type DeedsStanding,
  isOver,
} from '../deeds/place-deeds';
import { AppStories } from './app-stories';
import type { ComposedSummary } from './day-summary.state';
import { type Place, placeIdOf } from './summary-place';

/** Итог места за промежуток, каким его составили. */
export type ComposedDay = {
  readonly place: Place;
  readonly summary: ComposedSummary;
};

/** Всё, из чего складывают день компании. */
type Gathered = Omit<DeedsStanding, 'told' | 'scope'>;

/**
 * Итоги всех мест, где за промежуток что-то двигалось: прислало приложение —
 * его слова, помечено, а не прислано ничего — одна пометка об этом, прочее —
 * структурой из дел.
 */
export function composeDay(standing: Gathered): ComposedDay[] {
  const { places, deals, window } = standing;
  const dealOf = dealsAt(deals, window);
  const isPast = (place: Place) => {
    const deal = dealOf.get(placeIdOf(place));
    return isOver(place, deal && namedStateAt(deal, window));
  };
  const stories = new AppStories({ ...standing, isOver: isPast });
  const told = stories.all();
  const counted = new CountedPlaces({ ...standing, told, scope: 'moved' });
  const found = counted.all();
  /**
   * Помечено, и не прислали ничего: говорит об этом место, где стоит сама
   * метка. О закрытом к концу сказать нечего, и о заведённом после — тоже, если
   * ничего не записали.
   */
  const isUntold = (place: Place): boolean =>
    !stories.isCovered(place) && counted.isNamed(place);
  return places.flatMap((place): ComposedDay[] => {
    const story = told.get(placeIdOf(place));
    const deeds = found.get(placeIdOf(place))?.deeds;
    if (!story && !deeds && !isUntold(place)) return [];
    const about = {
      entered: stories.entered(place),
      minutes: stories.minutes(place),
    };
    if (!story) {
      const made = deeds ? 'deeds' : 'none';
      return [{ place, summary: { made, deeds, ...about } }];
    }
    const { text, people, blockers, alone } = story;
    const words = { text, people, blockers };
    return [{ place, summary: { made: 'app', words, alone, ...about } }];
  });
}
