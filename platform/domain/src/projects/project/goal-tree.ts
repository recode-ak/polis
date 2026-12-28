import type { ReadonlyAr } from 'dmg-core';
import type { ProjectAr } from './project.ar';
import type { Deciders } from './project.ar.types';

type Goal = ReadonlyAr<ProjectAr>;

/** Кто принимает: названный или, не назван никто, руководитель внешней. */
export type GoalAcceptor = {
  readonly personId: string;
  readonly isNamed: boolean;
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
   * порядок задан только здесь.
   */
  acceptorOf(goal: Goal): GoalAcceptor | undefined {
    const outer = this.outerOf(goal);
    const named = goal.acceptorId ?? outer?.acceptorId;
    if (named !== undefined) return { personId: named, isNamed: true };
    const personId = outer?.managerId;
    return personId === undefined ? undefined : { personId, isNamed: false };
  }

  /**
   * Чем связано решение: названный говорит сам, а со слов заказчика — только
   * когда не назван никто. Руководитель внешней не назван, ему можно.
   */
  decidersOf(goal: Goal): Deciders {
    const acceptor = this.acceptorOf(goal);
    const acceptorId = acceptor?.isNamed ? acceptor.personId : undefined;
    return { acceptorId, customer: this.customerOf(goal) };
  }

  /** Заказчик один на всё дерево — у верхней цели. */
  customerOf(goal: Goal): string | undefined {
    return this.upFrom(goal).at(-1)?.customer;
  }

  /** Прямые вложенные по порядку, и закрытые. */
  inside(goalId: string): readonly Goal[] {
    const { order } = GoalTree;
    return this.goals
      .filter((goal) => goal.goalId === goalId)
      .toSorted((a, b) => order(a) - order(b) || a.createdAt - b.createdAt);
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
    return {
      ...{ accepted: on(inside, 'accepted'), done: on(inside, 'done') },
      ...{ submitted: on(open, 'submitted'), started: on(open, 'started') },
      total: this.planned(goalId),
      stopped: inside.length - this.planned(goalId),
    };
  }

  /** Сколько прямых вложенных в плане: остановленные — как убранные стадии. */
  planned(goalId: string): number {
    const inside = this.inside(goalId);
    return inside.filter((goal) => goal.ending().state !== 'stopped').length;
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
