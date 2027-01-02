import {
  type Author,
  authorFields,
  ComparedName,
  type Happened,
  nextRecord,
  type PersonAuthor,
  personOf,
  type RecordAuthor,
  reworded,
  type Words,
} from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  type EventsOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { renewal } from '../renewal';
import type {
  AcceptGoal,
  AssignAcceptor,
  AssignManager,
  ChangeProject,
  CorrectWords,
  CreateProject,
  Deciders,
  Decision,
  GiveOwnPolis,
  NestedGoal,
  ProjectDetails,
  ProjectSummary,
  ReturnGoal,
  SubmitGoal,
  TransferProject,
} from './project.ar.types';
import { ProjectErrors } from './project.errors';
import { ProjectEvents } from './project.events';
import {
  type GoalStep,
  type NestedVo,
  ProjectState,
  type WordsField,
} from './project.state';
import { ProjectNoticeEvents } from './project-notice.events';

export const ProjectArDef = AggregateDef.define({
  name: 'project',
  label: 'Проект',
  description:
    'Дело компании как сейчас: результат, кто ведёт и кто принимает, у вложенной цели — её ход, чем закончено. Каждая перемена — ещё и событие: из них — история. Проект не удаляется.',
  state: ProjectState,
  events: { ...ProjectEvents, ...ProjectNoticeEvents },
  errors: ProjectErrors,
});

type ProjectEvent = EventsOf<typeof ProjectArDef>;

/** Проект выполнен, остановлен или отменён: он больше не меняется. */
type ClosedError = ErrorOf<typeof ProjectErrors.CLOSED>;

/** Ход вложенной цели не по порядку, или цель верхняя. */
type StepError =
  | ClosedError
  | ErrorOf<
      typeof ProjectErrors.NOT_NESTED | typeof ProjectErrors.GOAL_WRONG_STATE
    >;

/** Действие ничего не меняет. */
type SameError = ErrorOf<typeof ProjectErrors.NOTHING_CHANGED>;

/** Срок переносят или снимают без причины. */
type ReasonError = ErrorOf<typeof ProjectErrors.REASON_REQUIRED>;

/** Решение не может быть со слов заказчика. */
type DecisionError = ErrorOf<
  typeof ProjectErrors.ACCEPTOR_DECIDES | typeof ProjectErrors.CUSTOMER_ABSENT
>;

/** Срок уже называли, а причины его новой перемены нет. */
const isReasonMissing = (
  { firstDue }: { readonly firstDue?: string },
  reason: string | undefined,
): boolean => firstDue !== undefined && reason === undefined;

/** Правка не для этой цели: она сдана, вложенная или, наоборот, верхняя. */
type EditError = StepError | ErrorOf<typeof ProjectErrors.INSIDE_GOAL>;

/** Чем закрыли, если не выполнили. */
type HaltMark = {
  readonly cancelled?: true;
  readonly became?: string;
  readonly happened?: Happened;
};

/** Чем кончился — для отказа «закрыт». */
const endingOf = ({ state, closed }: ProjectState) => ({
  state,
  ...(closed?.cancelled && { cancelled: true }),
  ...(closed?.became && { became: closed.became }),
});

/** Проект, если он открыт: закрытый больше не меняется. */
const openOf = (project: ProjectState): Result<ProjectState, ClosedError> =>
  project.state === 'open'
    ? ok(project)
    : ProjectErrors.CLOSED.err(endingOf(project));

/** Кто ведёт цель; у проекта со своим полисом такого человека нет. */
function managerOf({ managerId }: ProjectState): string {
  if (managerId !== undefined) return managerId;
  // biome-ignore lint/plugin: ERR-01: недостижимо — проект со своим полисом отсеивает правило noOwnPolis
  throw new Error(
    'open-polis: у проекта со своим полисом руководитель — в нём',
  );
}

/** Ход вложенной цели, если она на названном. */
function nestedOf(
  project: ProjectState,
  step: GoalStep,
): Result<NestedVo, StepError> {
  const { nested } = project;
  if (!nested) return ProjectErrors.NOT_NESTED.err();
  const open = openOf(project);
  if (!open.ok) return open;
  return nested.step === step
    ? ok(nested)
    : ProjectErrors.GOAL_WRONG_STATE.err({ step: nested.step });
}

/**
 * Можно ли так изменить открытую: сданная ждёт приёмки, заказчик — у верхней,
 * «как проверить» — у вложенной.
 */
function checkEdit(
  { nested }: ProjectState,
  { customer, check }: ChangeProject,
): Result<void, EditError> {
  if (!nested) {
    return check === undefined ? ok() : ProjectErrors.NOT_NESTED.err();
  }
  if (nested.step === 'submitted') {
    return ProjectErrors.GOAL_WRONG_STATE.err({ step: nested.step });
  }
  // `null` — «для себя»: так у неё и есть.
  return customer === undefined || customer === null
    ? ok()
    : ProjectErrors.INSIDE_GOAL.err({ goalId: nested.goalId });
}

/** Чьё решение: названный говорит сам, заказчик — чужими устами. */
function decided(
  { acceptorId, customer }: Deciders,
  { basis, saidBy }: Decision,
) {
  if (basis !== 'customer') {
    return ok(acceptorId === undefined ? {} : { byAcceptor: true });
  }
  if (acceptorId !== undefined) return ProjectErrors.ACCEPTOR_DECIDES.err();
  return customer === undefined
    ? ProjectErrors.CUSTOMER_ABSENT.err()
    : ok({ customer, saidBy });
}

/**
 * О каком проекте весть и кому: приложению-хозяину управляющего полиса; его
 * нет — нет и вести. О вложенной прежних вестей нет: приложение на старом теге
 * сочло бы её проектом.
 */
const noticeOf = (
  { uuid, polisId, ownPolisId, nested }: ProjectState,
  app: string | undefined,
) =>
  app === undefined || nested
    ? undefined
    : { app, projectId: uuid, polisId: ownPolisId ?? polisId };

/** О какой вложенной весть и кому: хозяину полиса, где она стоит. */
const nestedNoticeOf = (
  { uuid, polisId, nested }: ProjectState,
  app: string | undefined,
) =>
  app === undefined || !nested
    ? undefined
    : { app, projectId: uuid, polisId, goalId: nested.goalId };

/** Весть о закрытии: у вложенной — своя. Переносят прошлое — сообщать не о чем. */
function closedNotice(
  state: ProjectState,
  app: string | undefined,
  outcome: string,
) {
  if (state.closed?.happened) return undefined;
  const about = noticeOf(state, app);
  if (about) return ProjectNoticeEvents.closed.make({ ...about, outcome });
  const nested = nestedNoticeOf(state, app);
  return (
    nested && ProjectNoticeEvents.nestedClosed.make({ ...nested, outcome })
  );
}

/** Сказанное без номера записи: он нужен только исправлению. */
function shown<S extends { readonly record: number }>(said: S | undefined) {
  if (!said) return undefined;
  const { record: _, ...rest } = said;
  return rest;
}

/**
 * Приёмка вложенной: кто, когда и слова лежат в `closed`. Закрыта без приёмки —
 * её нет.
 */
function acceptanceOf({ nested, closed }: ProjectState) {
  const { by, at, words } = closed ?? {};
  if (!nested?.acceptance || !by || !at || !words) return undefined;
  return { by, at, words, ...nested.acceptance };
}

/** Срок и первый названный. */
type Dues = { due?: string; firstDue?: string };

/**
 * Новый срок. Назвать впервые — не перенос; снять названный — перенос.
 * Возвращает, сколько переносов прибавилось.
 */
function moveDue(of: Dues, due: string | null): number {
  const moves = of.firstDue === undefined ? 0 : 1;
  of.due = due ?? undefined;
  of.firstDue ??= of.due;
  return moves;
}

/** Сказанное в записи: её номер и слова, какие в ней есть. */
type Said = { readonly record: number } & { [F in WordsField]?: Words };

/** Слова записи, что лежат в состоянии: при закрытии и в ходе вложенной. */
const saidIn = (
  { closed, nested }: ProjectState,
  record: number,
): Said | undefined =>
  [closed, nested?.submission, nested?.returned].find(
    (said) => said?.record === record,
  );

export class ProjectAr extends Aggregate<typeof ProjectArDef> {
  private constructor(state: ProjectState, events?: readonly ProjectEvent[]) {
    super(ProjectArDef, state, events);
  }

  static create(
    input: CreateProject,
    by: RecordAuthor,
    at: Timestamp,
  ): Result<ProjectAr, never> {
    const { uuid, polisId, ownPolisId, fromTask, inside, ...content } = input;
    const state: ProjectState = {
      ...ProjectAr.newState(uuid, at),
      polisId,
      ownPolisId,
      ...content,
      managerId: ownPolisId ? undefined : content.managerId,
      formerNames: [],
      firstDue: content.due,
      dueMoves: 0,
      state: 'open',
      // Прежнему коду, на случай отката: без этих полей он дело не откроет.
      stages: [],
      dropped: [],
      stageDueMoves: 0,
      addedAfterStart: 0,
      lastRecord: 0,
      ...(inside && {
        nested: {
          ...{ goalId: inside.goal.projectId, order: inside.order },
          ...{ check: inside.check, step: 'next' as const },
        },
      }),
    };
    const created = {
      ...nextRecord(state, by, at),
      ...content,
      ...{ fromTask, goal: inside?.goal },
      ...{ check: inside?.check, before: inside?.before },
    };
    return ok(new ProjectAr(state, [ProjectEvents.created.make(created)]));
  }

  static restore(snapshot: ProjectState): ProjectAr {
    return new ProjectAr(snapshot);
  }

  get polisId(): string {
    return this.state.polisId;
  }

  get isOpen(): boolean {
    return this.state.state === 'open';
  }

  /** Чем кончился: слова отказа `PROJECT_CLOSED`. */
  ending() {
    return endingOf(this.state);
  }

  /** Свой полис проекта; нет — это цель. */
  get ownPolisId(): string | undefined {
    return this.state.ownPolisId;
  }

  /** Внешняя цель, внутри которой стоит эта; нет — верхняя. */
  get goalId(): string | undefined {
    return this.state.nested?.goalId;
  }

  /** Место среди соседних; у верхней его нет. */
  get order(): number | undefined {
    return this.state.nested?.order;
  }

  /** День заведения в этой записи, а не названный прошлый. */
  get createdAt(): Timestamp {
    return this.state.createdAt;
  }

  /**
   * Сдана и ждёт приёмки — одна проверка на все правила. Одного `step` мало:
   * закрытие его не трогает.
   */
  get isSubmitted(): boolean {
    return this.isOpen && this.state.nested?.step === 'submitted';
  }

  /**
   * Ход вложенной; у верхней его нет. Закрытая — `accepted`, если приняли люди,
   * и `done`, если выполнило приложение; остановленная — на чём стояла.
   */
  get step(): GoalStep | 'accepted' | 'done' | undefined {
    const { state, nested } = this.state;
    if (state !== 'completed') return nested?.step;
    return nested && (nested.acceptance ? 'accepted' : 'done');
  }

  /**
   * Кто и когда взял вложенную в работу; нет — впереди, верхняя или начало
   * приложение: его начало — только в записи.
   */
  get started(): { readonly at: Timestamp; readonly by: string } | undefined {
    const { started } = this.state.nested ?? {};
    return started && { at: started.at, by: started.by };
  }

  /** Руководитель; у проекта со своим полисом его нет. */
  get managerId(): string | undefined {
    return this.state.managerId;
  }

  /** Заказчик, названный у самой цели; у вложенной — `GoalTree`. */
  get customer(): string | undefined {
    return this.state.customer;
  }

  /** Цель в «Текущих»; нет — в «Делах». */
  get isCurrent(): boolean {
    return this.state.current === true;
  }

  /** Кто назван принимать; нет — кто вместо него, говорит `GoalTree`. */
  get acceptorId(): string | undefined {
    return this.state.acceptorId;
  }

  /** Имя сейчас. */
  get name(): string {
    return this.state.name;
  }

  /**
   * Числится ли человек руководителем цели; прежний — уже нет. Проект со своим
   * полисом не числит никого: его руководитель — организатор того полиса.
   */
  isManagedBy(personId: string): boolean {
    return this.state.managerId === personId;
  }

  /** Как проект зовут и звали: нынешнее имя первым. */
  get names(): readonly string[] {
    return [this.state.name, ...this.state.formerNames];
  }

  /** Называется или назывался ли проект так: регистр и пробелы не в счёт. */
  hasHeldName(name: string): boolean {
    const wanted = new ComparedName(name);
    return this.names.some((held) => wanted.isSame(held));
  }

  /**
   * Закрыто ли тем, что этот полис сменил вид. Он работает дальше и может снова
   * стать проектом: такое дело не держит для него ни его самого, ни имён.
   */
  isPastOf(polisId: string | undefined): boolean {
    const { ownPolisId, closed } = this.state;
    return ownPolisId === polisId && closed?.became !== undefined;
  }

  /**
   * Новые имя, результат, заказчик, срок и, у вложенной, как проверить; в
   * событие — только новое. Перенести или снять срок — с причиной.
   */
  changeDetails(
    { reason, ...said }: ChangeProject,
    by: PersonAuthor,
    at: Timestamp,
  ): Result<void, EditError | SameError | ReasonError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const allowed = checkEdit(draft, said);
      if (!allowed.ok) return allowed;
      const { name, result, customer = null, due = null, nested } = draft;
      const check = nested?.check ?? null;
      const news = renewal(said, { name, result, customer, due, check });
      if (!news) return ProjectErrors.NOTHING_CHANGED.err();
      const { changed, was } = news;
      if (changed.due !== undefined && isReasonMissing(draft, reason)) {
        return ProjectErrors.REASON_REQUIRED.err();
      }
      if (changed.name !== undefined) {
        draft.formerNames.push(name);
        draft.name = changed.name;
      }
      if (changed.result !== undefined) {
        draft.result = changed.result;
        draft.resultChangedAt = at;
      }
      if (changed.customer !== undefined) {
        draft.customer = changed.customer ?? undefined;
      }
      if (changed.due !== undefined) {
        draft.dueMoves += moveDue(draft, changed.due);
      }
      if (nested && changed.check !== undefined) {
        nested.check = changed.check ?? undefined;
      }
      const record = nextRecord(draft, by, at);
      emit(ProjectEvents.changed.make({ ...record, ...changed, reason, was }));
      return ok();
    });
  }

  /** В «Текущие» своего полиса или в «Дела»; остальное прежнее. Цель ли это — в правилах. */
  move(
    current: boolean,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const was = { current: draft.current === true };
      if (was.current === current) return ProjectErrors.NOTHING_CHANGED.err();
      draft.current = current ? true : undefined;
      const said = { ...nextRecord(draft, by, at), current };
      emit(ProjectEvents.changed.make({ ...said, was }));
      return ok();
    });
  }

  /** Вести цель будет другой; цель ли это и член ли он компании — в правилах. */
  assignManager(
    { managerId, reason }: AssignManager,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const previous = managerOf(draft);
      if (previous === managerId) return ProjectErrors.NOTHING_CHANGED.err();
      draft.managerId = managerId;
      const said = { ...nextRecord(draft, by, at), managerId, reason };
      const was = { managerId: previous };
      emit(ProjectEvents.managerAssigned.make({ ...said, was }));
      return ok();
    });
  }

  /**
   * Кто будет принимать; `null` — снять. Из того ли он полиса — в правилах.
   * `ownerApp`, здесь и дальше, — кому весть: хозяин управляющего полиса, какой
   * он после перемены.
   */
  assignAcceptor(
    { acceptorId, reason }: AssignAcceptor,
    by: string,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const was = { acceptorId: draft.acceptorId ?? null };
      if (was.acceptorId === acceptorId) {
        return ProjectErrors.NOTHING_CHANGED.err();
      }
      draft.acceptorId = acceptorId ?? undefined;
      const said = { ...nextRecord(draft, by, at), acceptorId, reason };
      emit(ProjectEvents.acceptorAssigned.make({ ...said, was }));
      const about = noticeOf(draft, ownerApp);
      const now = { acceptorId: draft.acceptorId };
      if (about) {
        emit(ProjectNoticeEvents.acceptorChanged.make({ ...about, ...now }));
      }
      return ok();
    });
  }

  /**
   * Цель стала проектом: управляет ею теперь свой полис, и ведёт его
   * руководитель; принимающий, которого там нет, снят, и в «Текущих» её больше
   * нет. Остальное прежнее. Цель ли это и годится ли полис, сверяют правила.
   */
  giveOwnPolis(
    { ownPolis, managerId, reason, acceptors }: GiveOwnPolis,
    by: string,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const { acceptorId } = draft;
      const place = draft.current;
      const was = { managerId: managerOf(draft), current: place };
      draft.ownPolisId = ownPolis.polisId;
      draft.managerId = undefined;
      draft.current = undefined;
      const now = {
        ...{ ownPolis, managerId, reason },
        ...(place && { current: false as const }),
      };
      const said = { ...nextRecord(draft, by, at), ...now };
      if (acceptorId === undefined || acceptors.includes(acceptorId)) {
        emit(ProjectEvents.ownPolisGiven.make({ ...said, was }));
        return ok();
      }
      draft.acceptorId = undefined;
      const left = { acceptorId: null, was: { ...was, acceptorId } };
      emit(ProjectEvents.ownPolisGiven.make({ ...said, ...left }));
      const about = noticeOf(draft, ownerApp);
      if (about) emit(ProjectNoticeEvents.acceptorChanged.make({ ...about }));
      return ok();
    });
  }

  /**
   * Проект теперь у другого полиса, остальное при нём прежнее; принимающий,
   * которого там нет, снят. Вправе ли тот
   * его принять — имя, руководитель, — сверяют правила.
   */
  transfer(
    { polis, fromName, reason, acceptors }: TransferProject,
    by: string,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const { polisId, acceptorId } = draft;
      if (polisId === polis.polisId) return ProjectErrors.NOTHING_CHANGED.err();
      draft.polisId = polis.polisId;
      const said = { ...nextRecord(draft, by, at), polis, reason };
      const was = { polis: { polisId, name: fromName } };
      if (acceptorId === undefined || acceptors.includes(acceptorId)) {
        emit(ProjectEvents.changed.make({ ...said, was }));
        return ok();
      }
      draft.acceptorId = undefined;
      const left = { acceptorId: null, was: { ...was, acceptorId } };
      emit(ProjectEvents.changed.make({ ...said, ...left }));
      const about = noticeOf(draft, ownerApp);
      if (about) emit(ProjectNoticeEvents.acceptorChanged.make({ ...about }));
      return ok();
    });
  }

  /**
   * Выполнен — словами, что приняли. Без них — только тот, внутри кого что-то
   * сделано, `hasFinishedInside`: о вложенных знает `GoalTree`.
   */
  complete(
    by: Author,
    at: Timestamp,
    words?: string,
    happened?: Happened,
    ownerApp?: string,
    hasFinishedInside = false,
  ): Result<
    void,
    ClosedError | ErrorOf<typeof ProjectErrors.STAGES_NOT_ACCEPTED>
  > {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      if (words === undefined && !hasFinishedInside) {
        const none = { accepted: 0, total: 0 };
        return ProjectErrors.STAGES_NOT_ACCEPTED.err(none);
      }
      const said = nextRecord(draft, by, at);
      draft.state = 'completed';
      draft.closed = {
        ...{ record: said.no, at, ...authorFields(by) },
        ...(words !== undefined && { words: { text: words, at } }),
        ...(happened && { happened }),
      };
      emit(ProjectEvents.completed.make({ ...said, words, happened }));
      const notice = closedNotice(draft, ownerApp, 'completed');
      if (notice) emit(notice);
      return ok();
    });
  }

  /** Остановлен: сделанное внутри остаётся видно. */
  stop(
    reason: string,
    by: Author,
    at: Timestamp,
    happened?: Happened,
    ownerApp?: string,
  ): Result<void, ClosedError> {
    const mark = { ...(happened && { happened }) };
    return this.halt(reason, by, at, mark, ownerApp);
  }

  /** Отменён — остановлен с признаком: прежний тег четвёртого состояния не знает. */
  cancel(
    reason: string,
    by: PersonAuthor,
    at: Timestamp,
    happened?: Happened,
    ownerApp?: string,
  ): Result<void, ClosedError> {
    const mark = { cancelled: true, ...(happened && { happened }) } as const;
    return this.halt(reason, by, at, mark, ownerApp);
  }

  /**
   * Остановлена вместе с внешней: исход, день, автор и причина — её, на чём
   * стояла сама — видно. Внешняя уже закрыта; весть — одна, о ней. Агента
   * называет `by`: в состоянии внешней отметки нет.
   */
  stopWith(outer: ProjectAr, by: RecordAuthor): Result<void, ClosedError> {
    const { uuid, closed } = outer.state;
    if (!closed?.reason) {
      // biome-ignore lint/plugin: ERR-01: недостижимо — операция сначала останавливает внешнюю
      throw new Error('open-polis: внешняя цель ещё не остановлена');
    }
    const { at, cancelled, happened, reason } = closed;
    const mark = {
      ...(cancelled && { cancelled }),
      ...(happened && { happened }),
    };
    return this.halt(reason.text, by, at, mark, undefined, uuid);
  }

  /** Свой полис стал другого вида: он работает дальше, а дело закрыто. */
  become(
    kind: string,
    reason: string,
    by: string,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError> {
    return this.halt(reason, by, at, { became: kind }, ownerApp);
  }

  /** Чем и когда кончилось — для закрытия своего полиса; дело уже закрыто. */
  closing(): { readonly basis: string; readonly happened?: Happened } {
    const { name, state, closed } = this.state;
    const stopped = closed?.cancelled ? 'отменён' : 'остановлен';
    const basis = `Проект «${name}» ${state === 'completed' ? 'выполнен' : stopped}`;
    return { basis, ...(closed?.happened && { happened: closed.happened }) };
  }

  /**
   * Вложенную цель взяли в работу; внешняя сама от этого не начинается. Начало
   * от приложения — только в записи: поля для него прежние версии не прочтут.
   */
  startGoal(by: RecordAuthor, at: Timestamp): Result<void, StepError> {
    return this.change(at, (draft, emit) => {
      const found = nestedOf(draft, 'next');
      if (!found.ok) return found;
      const said = nextRecord(draft, by, at);
      found.value.step = 'started';
      if (said.by) found.value.started = { by: said.by, at };
      emit(ProjectEvents.goalStarted.make(said));
      return ok();
    });
  }

  /** Вложенная готова, по мнению сдающего. Закрыто ли внутри — в правилах. */
  submitGoal(
    { ready, where }: SubmitGoal,
    by: PersonAuthor,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, StepError> {
    return this.change(at, (draft, emit) => {
      const found = nestedOf(draft, 'started');
      if (!found.ok) return found;
      const said = nextRecord(draft, by, at);
      found.value.step = 'submitted';
      found.value.submission = {
        ...{ record: said.no, by: personOf(by), at },
        ready: { text: ready, at },
        where: { text: where, at },
      };
      emit(ProjectEvents.goalSubmitted.make({ ...said, ready, where }));
      const about = nestedNoticeOf(draft, ownerApp);
      if (about) emit(ProjectNoticeEvents.nestedAwaits.make(about));
      return ok();
    });
  }

  /**
   * Вложенная принята — и этим выполнена насовсем. Чьё решение, говорит дерево
   * (`deciders`): принимающий и заказчик бывают названы у внешней.
   */
  acceptGoal(
    { words, basis, saidBy }: AcceptGoal,
    deciders: Deciders,
    by: PersonAuthor,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, StepError | DecisionError> {
    return this.change(at, (draft, emit) => {
      const found = nestedOf(draft, 'submitted');
      if (!found.ok) return found;
      const whose = decided(deciders, { basis, saidBy });
      if (!whose.ok) return whose;
      const said = nextRecord(draft, by, at);
      const acceptance = { basis, ...whose.value };
      draft.state = 'completed';
      draft.closed = {
        record: said.no,
        at,
        by: personOf(by),
        words: { text: words, at },
      };
      found.value.acceptance = acceptance;
      emit(ProjectEvents.completed.make({ ...said, words, acceptance }));
      const notice = closedNotice(draft, ownerApp, 'completed');
      if (notice) emit(notice);
      return ok();
    });
  }

  /** Сдача вложенной не годится: она снова в работе, а сдача остаётся видна. */
  returnGoal(
    { words, basis, saidBy }: ReturnGoal,
    deciders: Deciders,
    by: PersonAuthor,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, StepError | DecisionError> {
    return this.change(at, (draft, emit) => {
      const found = nestedOf(draft, 'submitted');
      if (!found.ok) return found;
      const whose = decided(deciders, { basis, saidBy });
      if (!whose.ok) return whose;
      const said = nextRecord(draft, by, at);
      const times = (found.value.returned?.times ?? 0) + 1;
      found.value.step = 'started';
      found.value.returned = {
        ...{ record: said.no, times, by: personOf(by), at },
        ...{ words: { text: words, at }, basis, ...whose.value },
      };
      emit(ProjectEvents.goalReturned.make({ ...said, words, ...whose.value }));
      const about = nestedNoticeOf(draft, ownerApp);
      if (about) emit(ProjectNoticeEvents.nestedBack.make(about));
      return ok();
    });
  }

  /**
   * Новая редакция слов — своей записью; что в них сейчас, называет вызывающий
   * по событиям. Лежат эти слова и в самом проекте — меняются и там. Что
   * исправляет автор, решает право `canCorrect`.
   */
  correctWords(
    { record, field, was, text }: CorrectWords,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      typeof ProjectErrors.WORDS_ABSENT | typeof ProjectErrors.NOTHING_CHANGED
    >
  > {
    if (was === undefined) {
      return ProjectErrors.WORDS_ABSENT.err({ record, field });
    }
    if (was === text) return ProjectErrors.NOTHING_CHANGED.err();
    return this.change(at, (draft, emit) => {
      const place = saidIn(draft, record);
      const words = place?.[field];
      if (words) place[field] = reworded(words, text, at);
      const fix = { ...nextRecord(draft, by, at), record, field, text };
      emit(ProjectEvents.wordsCorrected.make({ ...fix, was: { text: was } }));
      return ok();
    });
  }

  /**
   * Вложенная в работе — с какого мига; начало приложение — с мига заведения:
   * его начало лежит только в записи.
   */
  get runningSince(): Timestamp | undefined {
    const { nested, createdAt } = this.state;
    if (this.step !== 'started' || !this.isOpen) return undefined;
    return nested?.started?.at ?? createdAt;
  }

  /** Когда вложенная перестала идти: сдали, а не сдавали — закрыли. */
  get pausedAt(): Timestamp | undefined {
    const { nested, closed } = this.state;
    if (nested?.step === 'submitted') return nested.submission?.at;
    return nested?.step === 'started' ? closed?.at : undefined;
  }

  /** Проект строкой списка. */
  summary(): ProjectSummary {
    return this.heading();
  }

  /** Проект сейчас. */
  details(): ProjectDetails {
    const { polisId, result, resultChangedAt, happened } = this.state;
    return {
      ...this.heading(),
      ...(happened && { happened }),
      ...{ polisId, result, resultChangedAt },
    };
  }

  /** Вложенная цель сейчас: ход, сдача, возврат, приёмка; у верхней — нет. */
  nestedDetails(): NestedGoal | undefined {
    const { nested, result } = this.state;
    const { step } = this;
    const { projectId, name, managerId, state, closed, since } = this.heading();
    // Руководитель у вложенной есть всегда: своего полиса у неё не бывает.
    if (!nested || !step || !managerId) return undefined;
    const { due, firstDue, dueMoves } = this.state;
    const { goalId, check, submission, returned } = nested;
    return {
      ...{ projectId, goalId, name, result, check, managerId },
      ...{ due, firstDue, dueMoves, since, state, step, closed },
      happened: this.state.happened,
      submission: shown(submission),
      returned: shown(returned),
      acceptance: acceptanceOf(this.state),
    };
  }

  /** Номер записи о последней сдаче; нет — не сдавали или цель верхняя. */
  get submissionRecord(): number | undefined {
    return this.state.nested?.submission?.record;
  }

  /** Все, кого называет проект сейчас; повторы возможны. */
  peopleIds(): readonly string[] {
    const { managerId, acceptorId, closed, nested } = this.state;
    const steps = [nested?.started, nested?.submission, nested?.returned];
    const authors = [closed, ...steps].map((said) => said?.by);
    return [managerId, acceptorId, ...authors].filter((id) => id !== undefined);
  }

  /** Закрыт с причиной, а не выполнен; отменённого и переведённого отличает признак. */
  private halt(
    reason: string,
    by: RecordAuthor,
    at: Timestamp,
    mark: HaltMark,
    ownerApp: string | undefined,
    stoppedWith?: string,
  ): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const said = nextRecord(draft, by, at);
      const why = { text: reason, at };
      draft.state = 'stopped';
      const record = { record: said.no, at, ...authorFields(by) };
      draft.closed = { ...record, ...mark, reason: why };
      emit(
        ProjectEvents.stopped.make({ ...said, ...mark, reason, stoppedWith }),
      );
      const { cancelled, became } = mark;
      const outcome = became ? 'became' : cancelled ? 'cancelled' : 'stopped';
      const notice = closedNotice(draft, ownerApp, outcome);
      if (notice) emit(notice);
      return ok();
    });
  }

  /** Что говорят и список, и сам проект. */
  private heading(): ProjectSummary {
    const { name, customer, managerId, due, firstDue, dueMoves } = this.state;
    const { uuid, ownPolisId, acceptorId, createdAt, state, closed } =
      this.state;
    const { current } = this.state;
    return {
      projectId: uuid,
      ownPolisId,
      current,
      since: createdAt,
      name,
      customer,
      managerId,
      acceptorId,
      due,
      firstDue,
      dueMoves,
      state,
      closed: shown(closed),
    };
  }
}
