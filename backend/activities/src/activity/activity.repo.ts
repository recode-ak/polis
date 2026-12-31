import type {
  ActivityAr,
  CountActivitiesUcDef,
} from '@polis/domain/activities';
import type { OutputOf, Timestamp } from 'dmg-core';
import type { Repository } from 'dmg-core/app';

type Named = readonly string[] | undefined;

/** Какие мероприятия нужны: не названо — не отбираем, пустой список — никакие. */
export type ActivityFilter = {
  readonly activityIds?: Named;
  readonly app?: string | undefined;
  readonly polisIds?: Named;
  readonly aboutIds?: Named;
  readonly kinds?: Named;
  readonly personIds?: Named;
  /** Где сейчас кто-то из `personIds`, а без них — кто угодно в списке. */
  readonly states?: Named;
  readonly openedBy?: string | undefined;
  readonly open?: boolean | undefined;
  readonly closedAfter?: Timestamp | undefined;
};

/** Чьи мероприятия считать; условия — как в `ActivityFilter`. */
export type CountFilter = Pick<
  ActivityFilter,
  'polisIds' | 'kinds' | 'open'
> & {
  readonly personIds: readonly string[];
  readonly openedAfter?: Timestamp | undefined;
};

/** Человек, вид, роль — и сколько раз. */
export type CountedLine = OutputOf<
  typeof CountActivitiesUcDef
>['items'][number];

type Page = {
  readonly offset?: number | undefined;
  readonly limit?: number | undefined;
};

export type ListedActivities = {
  /** Эта страница, новые сверху. */
  readonly found: readonly ActivityAr[];
  /** Сколько подходит всего. */
  readonly total: number;
};

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type ActivityRepo = Repository<ActivityAr> & {
  findById(uuid: string): Promise<ActivityAr | undefined>;
  /** Страница по отбору; прочие подходящие только считаются. */
  findListed(filter: ActivityFilter & Page): Promise<ListedActivities>;
  /** Счёт по человеку, виду и роли; считает база, мероприятий не читая. */
  count(filter: CountFilter): Promise<CountedLine[]>;
};
