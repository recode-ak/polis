import type { SummaryWindow } from '../company-day/summary-time';
import { actingDeal } from '../day-summary/acting-deal';
import type {
  Blocker,
  ComposedSummary,
} from '../day-summary/day-summary.state';
import {
  type DayRecord,
  type Place,
  PlaceTree,
  placeIdOf,
} from '../day-summary/summary-place';
import type { NearestMark } from '../reporting-mark/nearest-mark';
import { briefOf } from '../week-report/week-rows';
import {
  type DealSteps,
  type DealTask,
  stateAt,
  type TasksAt,
  tasksAt,
} from './deal-state';
import type {
  DealState,
  DealStep,
  GoalRow,
  PlaceDeeds,
  ProjectRow,
} from './deeds.state';
import {
  liftedBlocker,
  ofLastDay,
  ownBlockers,
  shownAs,
  topicsOf,
} from './place-notes';
import { planOf, projectRowOf, rowHeadOf } from './project-row';

/**
 * Что попадает в структуру: `moved` — только двигавшееся, итог дня; `open` —
 * и всё открытое, итог недели.
 */
export type DeedsScope = 'moved' | 'open';

/** Рассказ приложения: он и есть итог места, структуры у места нет. */
export type Told = Pick<ComposedSummary, 'text' | 'made' | 'alone'>;

/** Всё, из чего складывается структура, — по одной компании. */
export type DeedsStanding = {
  readonly places: readonly Place[];
  readonly deals: readonly DealSteps[];
  /** Задачи всех целей и «Текущих» всех полисов из `places`. */
  readonly tasks: readonly DealTask[];
  /** Записи промежутка, каждая у своего места. */
  readonly records: readonly DayRecord[];
  readonly marks: Pick<NearestMark, 'of' | 'isHere'>;
  /** Место → рассказ о нём, и о помеченном, собранный из присланного. */
  readonly told: ReadonlyMap<string, Told>;
  readonly window: SummaryWindow;
  readonly scope: DeedsScope;
};

export type DeedsOfPlace = {
  readonly place: Place;
  readonly deeds: PlaceDeeds;
  /** Двигалось ли что-нибудь; нет — неделя тихая. */
  readonly moved: boolean;
};

/** Место, посчитанное раз: из него и его итог, и строка над ним. */
type Counted = DeedsOfPlace & {
  /** Есть ли что показать за день или за неделю. */
  readonly isShown: boolean;
  /** Дело и на чём оно стояло; нет — компания или подразделение. */
  readonly deal?: DealSteps | undefined;
  readonly state?: DealState | undefined;
  /** Записи в нём и в целях внутри, и закрытые задачи. */
  readonly count: number;
  /** Ещё с мигами: по ним место выше выбирает последнюю. */
  readonly blockers: readonly Blocker[];
};
/** Записанное на само место. */
type Written = {
  readonly tasks: TasksAt;
  readonly records: readonly DayRecord[];
  /** Записей, и закрытых задач без них. */
  readonly count: number;
};
type CountedGoal = Counted & { readonly state: DealState };

/** Структура каждого места, о котором есть что сказать: id места → она. */
export const placeDeeds = (
  standing: DeedsStanding,
): ReadonlyMap<string, DeedsOfPlace> => new CountedPlaces(standing).all();

class CountedPlaces {
  private readonly tree: PlaceTree;
  private readonly dealAt: ReadonlyMap<string, DealSteps>;
  private readonly tasksOf: ReadonlyMap<string, readonly DealTask[]>;
  private readonly recordsAt: ReadonlyMap<string, readonly DayRecord[]>;
  private readonly counted = new Map<string, Counted | undefined>();

  constructor(private readonly standing: DeedsStanding) {
    const { places, deals, tasks, records, window } = standing;
    this.tree = new PlaceTree(places);
    // Дело со своим полисом — это он сам: и задачи прежней цели — в нём.
    const placeOf = new Map(
      deals.map(({ projectId, ownPolisId }) => [
        projectId,
        ownPolisId ?? projectId,
      ]),
    );
    const dealsAt = Map.groupBy(deals, (d) => d.ownPolisId ?? d.projectId);
    this.dealAt = new Map(
      [...dealsAt].flatMap(([id, same]) => {
        // Новое дело полиса могли завести уже после конца.
        const begun = same.filter((deal) => stateAt(deal, window));
        const deal = actingDeal(begun.length > 0 ? begun : same);
        return deal ? [[id, deal] as const] : [];
      }),
    );
    const homeOf = ({ goalId, polisId }: DealTask) =>
      goalId ? (placeOf.get(goalId) ?? goalId) : polisId;
    this.tasksOf = Map.groupBy(tasks, homeOf);
    const placeAt = new Map(places.map((place) => [placeIdOf(place), place]));
    const taskAt = new Map(
      tasks.map((task) => [task.taskId, placeAt.get(homeOf(task))]),
    );
    // Задача, закрытая раньше, а перенесённая сейчас: её запись — не об этом дне.
    const past = new Set(
      tasks
        .filter(({ closed }) => closed?.happened)
        .filter((task) => tasksAt([task], window).done.length === 0)
        .map(({ taskId }) => taskId),
    );
    this.recordsAt = Map.groupBy(
      records
        .filter(({ id }) => !past.has(id))
        .map((record) => {
          // Цель ушла — закрытая задача с ней, а запись о ней — в прежнем полисе.
          const at = record.kind === 'task' ? taskAt.get(record.id) : undefined;
          return at
            ? { ...record, polisId: at.polisId, goalId: at.goalId }
            : record;
        })
        .toSorted((a, b) => a.at - b.at || compare(a.id, b.id)),
      placeIdOf,
    );
  }

  all(): ReadonlyMap<string, DeedsOfPlace> {
    const found = this.tree.places.flatMap((place) => {
      const isSilent = this.isMarked(place) || this.isToldAbout(place);
      const one = isSilent ? undefined : this.of(place);
      if (!one?.isShown) return [];
      const { deeds, moved } = one;
      return [[placeIdOf(place), { place, deeds, moved }] as const];
    });
    return new Map(found);
  }

  private of(place: Place): Counted | undefined {
    const id = placeIdOf(place);
    if (!this.counted.has(id)) {
      const isDeal = place.kind === 'goal' || place.kind === 'project';
      const one = isDeal ? this.ofDeal(place) : this.ofCompany(place);
      this.counted.set(id, one);
    }
    return this.counted.get(id);
  }

  /** Цель или проект: само место и цели прямо в нём; ещё не завели — ничего. */
  private ofDeal(place: Place): Counted | undefined {
    const { window, told, scope } = this.standing;
    const isGoal = place.kind === 'goal';
    const deal = this.dealAt.get(placeIdOf(place));
    const state = deal && stateAt(deal, window);
    // Дела нет бывает лишь у проекта: записанное в нём не теряем.
    if (deal ? !state : isGoal) return undefined;

    const written = this.writtenAt(place);
    const { tasks, records } = written;
    const inside = this.goalsIn(place);
    const goals = inside.filter(({ isShown }) => isShown).toSorted(byStep);
    const isChanged = hasMoved(deal, state) && (state?.at ?? 0) >= window.from;
    const isTold = told.has(placeIdOf(place));
    const moved =
      isTold ||
      isChanged ||
      written.count > 0 ||
      inside.some((one) => one.moved);
    const isOfWeek = moved || !(state ? state.earlier : place.closed);

    const topics = topicsOf(records);
    const steps = sumOf(goals.map(({ state }) => stepOf(state)));
    const outside = isGoal
      ? inside.length > 0 && written.count > 0 && { count: written.count }
      : outsideOf([written]);
    const count = inside.reduce((sum, one) => sum + one.count, written.count);
    const total = tasks.doneTotal + tasks.open.length;
    const { done, open, doneTotal } = tasks;
    // Рассказанное, как и помеченное, говорит за себя само, и о том, что под ним.
    const isSilent = isOver(place, state) || this.isMarked(place) || isTold;
    const blockers = isSilent ? [] : this.blockersOf(place, records, inside);
    return {
      ...{ place, deal, state, moved, blockers, count },
      isShown: scope === 'moved' ? moved : isOfWeek,
      deeds: {
        ...(isGoal && state && { state }),
        ...(isGoal && deal?.current && { current: true as const }),
        ...(isGoal && { count }),
        goalsTotal: inside.length,
        ...(isGoal && total > 0 && { tasks: { done, open, doneTotal, total } }),
        ...(topics.length > 0 && { topics }),
        ...(goals.length > 0 && { goals: goals.map((g) => this.goalRow(g)) }),
        ...(outside && { outside }),
        ...(steps && { steps }),
        ...(blockers.length > 0 && { blockers: shownAs(blockers, window) }),
      },
    };
  }

  /**
   * Свои и по одной от целей внутри. У проекта и у цели с вложенными свои —
   * только за последний день, когда на них писали.
   */
  private blockersOf(
    place: Place,
    records: readonly DayRecord[],
    inside: readonly CountedGoal[],
  ): Blocker[] {
    const isPlain = place.kind === 'goal' && inside.length === 0;
    const own = isPlain ? records : ofLastDay(records, this.standing.window);
    return [
      ...ownBlockers(own),
      ...inside.flatMap(({ place, blockers }) =>
        liftedBlocker(placeIdOf(place), blockers),
      ),
    ];
  }

  private goalsIn(place: Place): CountedGoal[] {
    return this.tree.children(place).flatMap((one) => {
      const goal = one.kind === 'goal' ? this.of(one) : undefined;
      const { state } = goal ?? {};
      return goal && state ? [{ ...goal, state }] : [];
    });
  }

  /** Компания или подразделение: «Текущие» и строки всего внутри. */
  private ofCompany(place: Place): Counted {
    const shown = this.rowPlaces(place)
      .flatMap((one) => this.of(one) ?? [])
      .filter((one) => this.hasRow(one))
      .toSorted(byNeed);
    const projects = shown.map((one) => this.projectRow(one));
    // Цель с вложенными входит своими вложенными, прочая — сама.
    const steps = sumOf(
      projects.map(({ goalsTotal, steps, state }) =>
        goalsTotal ? steps : state && stepOf(state),
      ),
    );
    const own = [place, ...this.departmentsIn(place)];
    const outside = outsideOf(own.map((one) => this.writtenAt(one)));
    const count = outside?.count ?? 0;
    const moved =
      this.standing.told.has(placeIdOf(place)) ||
      count > 0 ||
      shown.some((one) => one.moved && !this.isUntold(one.place));
    const isOfWeek = this.standing.scope === 'open' && !place.closed;
    return {
      ...{ place, moved, isShown: moved || isOfWeek },
      ...{ count, blockers: [] },
      deeds: {
        ...(projects.length > 0 && { projects }),
        ...(outside && { outside }),
        ...(steps && { steps }),
      },
    };
  }

  /**
   * Подразделения внутри, чьи «Текущие» — и его: строкой они не стоят. Помеченное
   * и рассказанное говорят за себя сами.
   */
  private departmentsIn(place: Place): Place[] {
    return this.tree.children(place).flatMap((one) => {
      if (one.kind !== 'department' || this.isMarked(one)) return [];
      const story = this.standing.told.get(placeIdOf(one));
      const inside = story && !story.alone ? [] : this.departmentsIn(one);
      return story ? inside : [one, ...inside];
    });
  }

  /** Записанное на само место: задачи, записи и их число с закрытыми. */
  private writtenAt(place: Place): Written {
    const id = placeIdOf(place);
    const tasks = tasksAt(this.tasksOf.get(id) ?? [], this.standing.window);
    const records = this.recordsAt.get(id) ?? [];
    // О закрытой задаче есть и запись: вместе они — одно.
    const written = new Set(records.map((record) => record.id));
    const silent = tasks.done.filter(({ taskId }) => !written.has(taskId));
    return { tasks, records, count: records.length + silent.length };
  }

  /**
   * О чём строки: проекты на любой глубине и цели, что стоят прямо в компании
   * или её подразделениях; прочие цели — в строках своих проектов. Само
   * подразделение — лишь когда о нём рассказ или на нём метка.
   */
  private rowPlaces(place: Place): Place[] {
    const { told, marks } = this.standing;
    const isCovered = place.kind === 'project' || told.has(placeIdOf(place));
    return this.tree.children(place).flatMap((one) => {
      if (one.kind === 'goal') return isCovered ? [] : [one];
      const story = told.get(placeIdOf(one));
      const isRow = one.kind === 'project' || story || marks.isHere(one);
      // Рассказ не только о самом месте — уже и обо всём, что внутри.
      const inside = story && !story.alone ? [] : this.rowPlaces(one);
      return isRow ? [one, ...inside] : inside;
    });
  }

  /** Помеченному без рассказа строка — лишь в дне и там, где сама метка. */
  private hasRow({ place, isShown, state }: Counted): boolean {
    const { marks, scope } = this.standing;
    if (!this.isUntold(place)) return isShown;
    return scope === 'moved' && marks.isHere(place) && !isOver(place, state);
  }

  private goalRow(one: CountedGoal): GoalRow {
    const { place, deal, state, count, deeds } = one;
    const row = {
      ...{ goalId: placeIdOf(place), state, count },
      ...(deal?.current && { current: true as const }),
    };
    const brief = this.briefAt(place);
    if (brief) return { ...row, brief };
    return this.isMarked(place) ? row : { ...row, ...planOf(deal?.due, deeds) };
  }

  private projectRow({ place, deal, deeds }: Counted): ProjectRow {
    const head = rowHeadOf(place, deeds);
    const brief = this.briefAt(place);
    if (brief) return { ...head, brief };
    return this.isMarked(place) ? head : projectRowOf(place, deal?.due, deeds);
  }

  private isMarked(place: Place): boolean {
    return this.standing.marks.of(place) !== undefined;
  }

  /** Помечено, и приложение ничего не прислало. */
  private isUntold(place: Place): boolean {
    return this.isMarked(place) && !this.standing.told.has(placeIdOf(place));
  }

  private briefAt(place: Place): string | undefined {
    const told = this.standing.told.get(placeIdOf(place));
    return told && briefOf(told);
  }

  /** Рассказали о самом месте или, у цели, о чём-то над ней в её полисе. */
  private isToldAbout(place: Place): boolean {
    return this.tree
      .upToPolis(place)
      .some((one) => this.standing.told.has(placeIdOf(one)));
  }
}

const compare = (a: string, b: string) => Number(a > b) - Number(a < b);
/** Без срока — после любого срока. */
const NO_DUE = '~';

const byDue = (a: Counted, b: Counted): number =>
  compare(a.deal?.due ?? NO_DUE, b.deal?.due ?? NO_DUE) ||
  a.place.name.localeCompare(b.place.name, 'ru') ||
  compare(placeIdOf(a.place), placeIdOf(b.place));

/** Цель, закрытая до промежутка, — после всех прочих. */
const isEarlier = ({ place, state }: Counted): boolean =>
  place.kind === 'goal' && state?.earlier === true;

/** Компании: сперва с живой помехой, последними — закрытые раньше цели. */
const byNeed = (a: Counted, b: Counted): number =>
  Number(isEarlier(a)) - Number(isEarlier(b)) ||
  Number(b.blockers.length > 0) - Number(a.blockers.length > 0) ||
  byDue(a, b);

/** Ждёт приёмки, закрытые, в работе с движением и без, впереди, прежние. */
const turnOf = ({ state: { step, earlier }, moved }: CountedGoal): number => {
  if (earlier) return 5;
  if (step === 'submitted') return 0;
  if (step === 'next') return 4;
  if (step !== 'started') return 1;
  return moved ? 2 : 3;
};
const byStep = (a: CountedGoal, b: CountedGoal): number =>
  turnOf(a) - turnOf(b) || byDue(a, b);

const isClosed = (state: DealState | undefined): boolean =>
  state !== undefined && ['accepted', 'done', 'stopped'].includes(state.step);

/** Кончилось ли к концу промежутка; дела нет — закрыт ли полис. */
const isOver = (place: Place, state: DealState | undefined): boolean =>
  state ? isClosed(state) : place.closed === true;

/** Сменилось ли состояние: завести — ещё не сдвинуть. */
const hasMoved = (
  deal: DealSteps | undefined,
  state: DealState | undefined,
): boolean =>
  isClosed(state) || (deal?.goalId !== undefined && state?.step !== 'next');

/** «Текущие»: своё и подразделений внутри; ни записей, ни задач — ничего. */
function outsideOf(written: readonly Written[]) {
  const sum = (of: (one: Written) => number) =>
    written.reduce((total, one) => total + of(one), 0);
  const count = sum((one) => one.count);
  const done = sum(({ tasks }) => tasks.done.length);
  const open = sum(({ tasks }) => tasks.open.length);
  if (count + done + open === 0) return undefined;
  return { count, ...(done + open > 0 && { tasks: { done, open } }) };
}

type Steps = NonNullable<PlaceDeeds['steps']>;
const STEPS = [
  'submitted',
  'started',
  'next',
  'accepted',
  'done',
  'stopped',
] as const satisfies readonly DealStep[];

/** В счёте — открытые и закрытые за промежуток. */
const stepOf = ({ step, earlier }: DealState): Steps =>
  earlier ? {} : { [step]: 1 };

/** Сумма по состояниям; нулей нет, считать нечего — нет и её. */
function sumOf(all: readonly (Steps | undefined)[]): Steps | undefined {
  const sums = STEPS.flatMap((step) => {
    const sum = all.reduce((total, one) => total + (one?.[step] ?? 0), 0);
    return sum > 0 ? [[step, sum] as const] : [];
  });
  return sums.length > 0 ? Object.fromEntries(sums) : undefined;
}
