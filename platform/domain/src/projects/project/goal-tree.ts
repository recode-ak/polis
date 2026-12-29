import type { ReadonlyAr, Timestamp } from 'dmg-core';
import type { ProjectAr } from './project.ar';
import type { Deciders } from './project.ar.types';

type Goal = ReadonlyAr<ProjectAr>;

/** Кто принимает: названный или, не назван никто, руководитель внешней. */
export type GoalAcceptor = {
  readonly personId: string;
  readonly isNamed: boolean;
};

/** Кто назван принимающим и у какой цели. */
export type NamedAcceptor = {
  readonly personId: string;
  readonly projectId: string;
};

/** Сколько прямых вложенных на каком ходу; `total` — без остановленных. */
export type GoalCount = {
  readonly accepted: number;
  readonly done: number;
  readonly submitted: number;
  readonly started: number;
  readonly total: number;
  readonly stopped: number;
};

/** Место между соседними: дробное, поэтому сами они не меняются. */
const between = (left: number | undefined, right: number): number =>
  left === undefined ? right - 1 : (left + right) / 2;

/**
 * Дерево целей одного полиса: что вложенная берёт у внешних и кто стоит рядом.
 * Сама цель знает только свою внешнюю, поэтому об остальном спрашивают здесь.
 */
export class GoalTree {
  /** `goals` — все дела полиса, и закрытые. */
  constructor(private readonly goals: readonly Goal[]) {}

  /** Ведёт ли человек эту цель или любую внешнюю над ней. */
  isManagedBy(goal: Goal, personId: string): boolean {
    return this.upFrom(goal).some((one) => one.isManagedBy(personId));
  }

  /**
   * Кто принимает: названный у самой цели, нет — у прямой внешней, нет — её
   * руководитель; выше не смотрят. Нет и его — любой организатор. Решение 280,
   * порядок задан только здесь и в `namedOf`.
   */
  acceptorOf(goal: Goal): GoalAcceptor | undefined {
    const named = this.namedOf(goal);
    if (named) return { personId: named.personId, isNamed: true };
    const personId = this.outerOf(goal)?.managerId;
    return personId === undefined ? undefined : { personId, isNamed: false };
  }

  /** Кого назвали принимать эту цель: у неё самой или у прямой внешней. */
  namedOf(goal: Goal): NamedAcceptor | undefined {
    for (const one of [goal, this.outerOf(goal)]) {
      if (!one?.acceptorId) continue;
      return { personId: one.acceptorId, projectId: one.uuid };
    }
    return undefined;
  }

  /**
   * Чем связано решение: названный говорит сам, а со слов заказчика — только
   * когда не назван никто. Руководитель внешней не назван, ему можно.
   */
  decidersOf(goal: Goal): Deciders {
    const acceptorId = this.namedOf(goal)?.personId;
    return { acceptorId, customer: this.customerOf(goal) };
  }

  /** Заказчик один на всё дерево — у верхней цели. */
  customerOf(goal: Goal): string | undefined {
    return this.upFrom(goal).at(-1)?.customer;
  }

  /** Внешние над целью, сверху вниз; у верхней их нет. */
  outside(goal: Goal): readonly Goal[] {
    return this.upFrom(goal).slice(1).toReversed();
  }

  /** Прямые вложенные по порядку, и закрытые. */
  inside(goalId: string): readonly Goal[] {
    const { order } = GoalTree;
    return this.goals
      .filter((goal) => goal.goalId === goalId)
      .toSorted((a, b) => order(a) - order(b) || a.createdAt - b.createdAt);
  }

  /**
   * С какого мига вложенная идёт одна: рядом не идёт никакая, а кто шёл — сдан
   * или закрыт раньше. Идёт не одна или не идёт — такого мига нет.
   */
  aloneSince(goal: Goal): Timestamp | undefined {
    const { goalId, runningSince } = goal;
    if (goalId === undefined || runningSince === undefined) return undefined;
    const beside = this.inside(goalId).filter(({ uuid }) => uuid !== goal.uuid);
    if (beside.some((one) => one.runningSince !== undefined)) return undefined;
    const paused = beside.flatMap(({ pausedAt }) => pausedAt ?? []);
    return Math.max(runningSince, ...paused);
  }

  /** Всё, что внутри, на любой глубине: внешняя раньше своей вложенной. */
  below(goalId: string): readonly Goal[] {
    return this.inside(goalId).flatMap((goal) => [
      goal,
      ...this.below(goal.uuid),
    ]);
  }

  /** Принята или сделана ли хоть одна прямая вложенная: внешней есть чем кончиться. */
  hasFinished(goalId: string): boolean {
    const inside = this.inside(goalId);
    return inside.some((goal) => goal.ending().state === 'completed');
  }

  /** Счёт прямых вложенных; внутри ничего не заводили — его нет. */
  count(goalId: string): GoalCount | undefined {
    const inside = this.inside(goalId);
    if (inside.length === 0) return undefined;
    const open = inside.filter((goal) => goal.isOpen);
    const on = (goals: readonly Goal[], step: Goal['step']) =>
      goals.filter((goal) => goal.step === step).length;
    const stopped = inside.filter((goal) => goal.ending().state === 'stopped');
    return {
      ...{ accepted: on(inside, 'accepted'), done: on(inside, 'done') },
      ...{ submitted: on(open, 'submitted'), started: on(open, 'started') },
      total: inside.length - stopped.length,
      stopped: stopped.length,
    };
  }

  /** Место для новой: перед названной соседней, не названа — последней. */
  placeFor(goalId: string, before?: string): number {
    const orders = this.inside(goalId).map(GoalTree.order);
    const at = this.inside(goalId).findIndex(({ uuid }) => uuid === before);
    const next = orders[at];
    return next === undefined
      ? (orders.at(-1) ?? 0) + 1
      : between(orders[at - 1], next);
  }

  private static order({ order = 0 }: Goal): number {
    return order;
  }

  /** Сама цель и внешние над ней, до верхней. */
  private upFrom(goal: Goal): readonly Goal[] {
    const outer = this.outerOf(goal);
    return outer ? [goal, ...this.upFrom(outer)] : [goal];
  }

  private outerOf({ goalId }: Goal): Goal | undefined {
    return this.goals.find(({ uuid }) => uuid === goalId);
  }
}
