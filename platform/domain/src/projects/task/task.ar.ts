import {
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
import type * as v from 'valibot';
import { renewal } from '../renewal';
import { TaskErrors } from './task.errors';
import { TaskEvents } from './task.events';
import { type AppTaskOutcome, TaskState } from './task.state';
import { TaskNoticeEvents } from './task-notice.events';

export const TaskArDef = AggregateDef.define({
  name: 'task',
  label: 'Задача',
  description:
    'Поручение человеку в «Текущих» полиса или в его цели: что сделать, к какому дню, кто поставил, кто делает или из кого ждут, кто возьмёт, и чем кончилось. Или задача приложения: её открывает, меняет и закрывает оно само, а люди делают дело в нём. Каждая перемена — ещё и событие: из них — история. Закрытая не открывается, задачи не удаляются.',
  state: TaskState,
  events: { ...TaskEvents, ...TaskNoticeEvents },
  errors: TaskErrors,
});

type TaskEvent = EventsOf<typeof TaskArDef>;
type ClosedError = ErrorOf<typeof TaskErrors.CLOSED>;
type NotDoneError = ErrorOf<typeof TaskErrors.NOT_DONE>;
type SameError = ErrorOf<typeof TaskErrors.NOTHING_CHANGED>;
/** Задача уже не для него: сам отказался или её делают. */
type LateError =
  | ErrorOf<typeof TaskErrors.ALREADY_DECLINED>
  | ErrorOf<typeof TaskErrors.TAKEN>;

/** Цель: в задаче остаётся id, в записи истории — и имя на тот день. */
export type TaskGoal = { readonly projectId: string; readonly name: string };

/**
 * Кого называют: `assigneeId` — назначают; иначе — список `personIds`, из него
 * берут сами. Не названо ни то ни другое — людей нет, задачу ведёт агент.
 */
export type NamedPeople = {
  readonly assigneeId?: string;
  readonly personIds?: readonly string[];
};

/** Вход постановки задачи. */
export type CreateTask = NamedPeople & {
  readonly uuid: string;
  readonly polisId: string;
  /** Нет — в «Текущие». */
  readonly goal?: TaskGoal;
  readonly text: string;
  readonly due?: string;
};

/** Новые люди вместо прежних. */
export type AssignTask = NamedPeople & { readonly reason: string };

/** Правка: `due: null` — снять срок. */
export type ChangeTask = {
  readonly text?: string;
  readonly due?: string | null;
};

/** Куда перемещают и где лежит сейчас; `null` — «Текущие». */
export type MoveTask = {
  readonly goal: TaskGoal | null;
  readonly was: TaskGoal | null;
};

/** Задача приложения целиком: чего не назвали, того у неё нет. */
export type AppTask = {
  readonly kind: string;
  readonly key: string;
  readonly refs: Readonly<Record<string, string>>;
  readonly polisId: string;
  /** Нет — в «Текущие». */
  readonly goal?: TaskGoal;
  readonly text: string;
  readonly personIds: readonly string[];
  readonly due?: string;
  readonly expiresAt?: Timestamp;
  /** Людям о ней не сообщать: вестей «досталась» нет. */
  readonly quiet?: true;
};

/** Новая: ещё и с какого мига ждёт; у открытой он прежний. */
export type OpenAppTask = AppTask & {
  readonly uuid: string;
  readonly since?: Timestamp;
};

/** Та же задача, названная снова; `wasGoal` — где лежит сейчас, с именем. */
export type RestateTask = AppTask & { readonly wasGoal: TaskGoal | null };

type Outcome = v.InferOutput<typeof AppTaskOutcome>;

type OpenState = 'waiting' | 'active' | 'open';
/** Открыта ли — и по строке хранилища, до сборки задачи. */
export const isOpenState = (state: TaskState['state']): state is OpenState =>
  state === 'waiting' || state === 'active' || state === 'open';

/** Чем кончилась — для отказа «закрыта». */
const refusalOf = ({ state, closed }: TaskState) => ({
  state,
  ...(closed?.projectId && { projectId: closed.projectId }),
});

const openOf = (task: TaskState): Result<void, ClosedError> =>
  isOpenState(task.state) ? ok() : TaskErrors.CLOSED.err(refusalOf(task));

/** Чем закрыта, если выполнил её человек: слова бывают только у такой. */
const doneOf = ({
  state,
  closed,
}: TaskState): Result<NonNullable<TaskState['closed']>, NotDoneError> =>
  state === 'done' && closed?.by !== undefined
    ? ok(closed)
    : TaskErrors.NOT_DONE.err({ state });

/** Кого назвали — для записи; повторы в списке схлопнуты. */
const saidPeople = ({ assigneeId, personIds = [] }: NamedPeople) =>
  assigneeId === undefined
    ? { personIds: [...new Set(personIds)] }
    : { assigneeId };

/** Они же списком. */
const namedIn = ({
  assigneeId,
  personIds = [],
}: NamedPeople): readonly string[] =>
  assigneeId === undefined ? personIds : [assigneeId];

/** Те же люди в самой задаче: назначенный делает, список ждёт. */
const standing = (
  { assigneeId, personIds }: ReturnType<typeof saidPeople>,
  at: Timestamp,
): Pick<TaskState, 'state' | 'assignee' | 'people'> =>
  assigneeId === undefined
    ? { state: 'waiting', people: personIds?.map((personId) => ({ personId })) }
    : {
        state: 'active',
        assignee: { personId: assigneeId, how: 'assigned', at },
      };

/** Кто из списка не отказался. Ушёл ли он из полиса, задача не знает. */
const inForce = ({ people = [] }: Pick<TaskState, 'people'>): string[] =>
  people
    .filter(({ declinedAt }) => declinedAt === undefined)
    .map(({ personId }) => personId);

/** Открыта, и сам он от неё ещё не отказался. */
const pendingFor = (
  draft: TaskState,
  by: string,
): Result<void, ClosedError | ErrorOf<typeof TaskErrors.ALREADY_DECLINED>> => {
  const open = openOf(draft);
  if (!open.ok) return open;
  const said = draft.people?.find(({ personId }) => personId === by);
  return said?.declinedAt === undefined
    ? ok()
    : TaskErrors.ALREADY_DECLINED.err();
};

const isSameRefs = (one: AppTask['refs'], other: AppTask['refs']) =>
  isSameSet(Object.keys(one), Object.keys(other)) &&
  Object.entries(one).every(([name, value]) => other[name] === value);

/** Приложение задачи; поручение оно не меняет — это ошибка кода. */
const appOf = ({ uuid, app }: TaskState) => {
  if (app) return app;
  // biome-ignore lint/plugin: ERR-01 — ошибка кода, а не отказ: операции ищут такую задачу по имени приложения
  throw new Error(`Задача ${uuid} — поручение человека, а не приложения`);
};

const isSameSet = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((id) => other.includes(id));

/** О какой задаче весть и кому: приложению `app`. */
const noticeOf = ({ uuid, polisId }: TaskState, app: string) => {
  return { app, taskId: uuid, polisId };
};

/** Каждому своя весть «досталась»; адресата нет — ни одной. */
const openedTo = (
  personIds: Iterable<string>,
  task: TaskState,
  app: string | undefined,
) => {
  if (app === undefined) return [];
  const { kind, key, refs } = task.app ?? {};
  const more = task.app && { kind, key, refs };
  return [...personIds].map((personId) =>
    TaskNoticeEvents.opened.make({ ...noticeOf(task, app), personId, ...more }),
  );
};

/** Весть «закрыта» — вслед за записью об этом. */
const settledOf = (task: TaskState, app: string | undefined) => {
  if (app === undefined) return [];
  const { authorId, state: outcome } = task;
  const { kind, key } = task.app ?? {};
  const whose = task.app ? { kind, key } : { authorId };
  return [
    TaskNoticeEvents.settled.make({
      ...noticeOf(task, app),
      outcome,
      ...whose,
    }),
  ];
};

/** Закрыть открытую; возвращает номер, время и автора записи об этом. */
const closeAs = (
  draft: TaskState,
  state: Exclude<TaskState['state'], OpenState>,
  by: RecordAuthor,
  at: Timestamp,
  more: {
    readonly reason?: string;
    readonly projectId?: string;
    readonly words?: Words;
  } = {},
): Result<ReturnType<typeof nextRecord>, ClosedError> => {
  const open = openOf(draft);
  if (!open.ok) return open;
  const said = nextRecord(draft, by, at);
  draft.state = state;
  const person = said.by !== undefined && { by: said.by };
  draft.closed = { record: said.no, ...person, at, ...more };
  return ok(said);
};

/**
 * Чем кончилась — для ответов: номер записи читателю ни к чему, а причина — в
 * том же виде, что у проекта. Исправлять её пока нельзя: день — сама запись.
 * Слова о сделанном уже в этом виде.
 */
const endingOf = ({
  record: _,
  reason: text,
  ...said
}: NonNullable<TaskState['closed']>) => ({
  ...said,
  ...(text && { reason: { text, at: said.at } satisfies Words }),
});

export class TaskAr extends Aggregate<typeof TaskArDef> {
  private constructor(state: TaskState, events?: readonly TaskEvent[]) {
    super(TaskArDef, state, events);
  }

  /** `ownerApp`, здесь и дальше, — кому вести: хозяин полиса; нет — их нет. */
  static create(
    { uuid, assigneeId, personIds, goal, ...content }: CreateTask,
    by: PersonAuthor,
    at: Timestamp,
    ownerApp?: string,
  ): Result<TaskAr, never> {
    const named = saidPeople({ assigneeId, personIds });
    const state: TaskState = {
      ...TaskAr.newState(uuid, at),
      ...content,
      ...(goal && { goalId: goal.projectId }),
      authorId: personOf(by),
      ...standing(named, at),
      lastRecord: 0,
    };
    const created = {
      ...nextRecord(state, by, at),
      ...content,
      ...(goal && { goal }),
      ...named,
    };
    const called = namedIn(named).filter((id) => id !== personOf(by));
    return ok(
      new TaskAr(state, [
        TaskEvents.created.make(created),
        ...openedTo(called, state, ownerApp),
      ]),
    );
  }

  /** Задача от приложения `name`; ведёт ли оно полис, сверила операция. */
  static createByApp(
    { uuid, kind, key, refs, since, expiresAt, ...said }: OpenAppTask,
    name: string,
    at: Timestamp,
  ): Result<TaskAr, never> {
    const { goal, personIds: named, quiet, ...content } = said;
    const personIds = [...new Set(named)];
    const times = { since, expiresAt };
    const state: TaskState = {
      ...TaskAr.newState(uuid, at),
      ...content,
      ...(goal && { goalId: goal.projectId }),
      app: { name, kind, key, refs, ...times },
      people: personIds.map((personId) => ({ personId })),
      state: 'open',
      lastRecord: 0,
    };
    const opened = {
      ...nextRecord(state, { app: name }, at),
      ...{ taskKind: kind, key, refs, goal, ...content, ...times, personIds },
    };
    return ok(
      new TaskAr(state, [
        TaskEvents.appOpened.make(opened),
        ...(quiet ? [] : openedTo(personIds, state, name)),
      ]),
    );
  }

  static restore(snapshot: TaskState): TaskAr {
    return new TaskAr(snapshot);
  }

  get polisId(): string {
    return this.state.polisId;
  }

  /** Цель, в которой лежит; нет — в «Текущих». */
  get goalId(): string | undefined {
    return this.state.goalId;
  }

  /** Что сделать. */
  get text(): string {
    return this.state.text;
  }

  /** Чья задача, если её открыло приложение; нет — поручение человека. */
  get app() {
    const { app } = this.state;
    return app && { name: app.name, kind: app.kind, key: app.key };
  }

  /** Нет — открыло приложение. */
  get authorId(): string | undefined {
    return this.state.authorId;
  }

  /**
   * Ведёт ли агент: поручение, где людей нет. Поручили людям — уже нет; у
   * закрытой ответ тот же, что был у открытой.
   */
  get isOfAgent(): boolean {
    const { app, assignee, people } = this.state;
    return app === undefined && !assignee && people?.length === 0;
  }

  /** Он исполнитель, и больше задача не называет никого, и из отказавшихся. */
  isOnlyOn(personId: string): boolean {
    const { assignee, people = [] } = this.state;
    return (
      assignee?.personId === personId &&
      people.every((one) => one.personId === personId)
    );
  }

  /** С какого мига ждёт: по нему задача стоит в списках. */
  get waitsSince(): Timestamp {
    return this.state.app?.since ?? this.state.createdAt;
  }

  get isOpen(): boolean {
    return isOpenState(this.state.state);
  }

  get due(): string | undefined {
    return this.state.due;
  }

  /** Цель, которой стала; есть ли она сама, задача не знает. */
  get becameId(): string | undefined {
    return this.state.closed?.projectId;
  }

  /** Чем кончилась: слова отказа `TASK_CLOSED`. */
  ending() {
    return refusalOf(this.state);
  }

  isAssignedTo(personId: string): boolean {
    return this.state.assignee?.personId === personId;
  }

  /** Исполнитель или любой в списке, и тот, кто уже отказался. */
  isNamed(personId: string): boolean {
    const { people = [] } = this.state;
    return (
      this.isAssignedTo(personId) ||
      people.some((person) => person.personId === personId)
    );
  }

  /**
   * Его ли это работа, сейчас или в прошлом: исполнитель, а в задаче приложения
   * — любой, кого оно назвало. Предложили, но не взял, или отказался — нет.
   */
  isWorkOf(personId: string): boolean {
    const { app, state } = this.state;
    if (app) return this.isNamed(personId);
    return state !== 'declined' && this.isAssignedTo(personId);
  }

  /**
   * Кому её делать: исполнитель, а пока ждёт — все, кто не отказался; у закрытой
   * — никто. У задачи приложения — все, кого оно назвало. В полисе ли они ещё,
   * задача не знает.
   */
  get doerIds(): readonly string[] {
    const { state, assignee } = this.state;
    if (state === 'waiting' || state === 'open') return inForce(this.state);
    return state === 'active' && assignee ? [assignee.personId] : [];
  }

  /** В цель того же полиса или в «Текущие»; люди и срок прежние. */
  move(
    { goal, was }: MoveTask,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      if (draft.goalId === goal?.projectId) {
        return TaskErrors.NOTHING_CHANGED.err();
      }
      draft.goalId = goal?.projectId;
      const said = nextRecord(draft, by, at);
      emit(TaskEvents.moved.make({ ...said, goal, was: { goal: was } }));
      return ok();
    });
  }

  /** Что сделать и срок; в событие — только новое. */
  changeDetails(
    said: ChangeTask,
    by: PersonAuthor,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const { text, due = null } = draft;
      const news = renewal<Required<ChangeTask>>(said, { text, due });
      if (!news) return TaskErrors.NOTHING_CHANGED.err();
      const { changed, was } = news;
      if (changed.text !== undefined) draft.text = changed.text;
      if (changed.due !== undefined) draft.due = changed.due ?? undefined;
      const record = nextRecord(draft, by, at);
      emit(TaskEvents.changed.make({ ...record, ...changed, was }));
      return ok();
    });
  }

  /** Человек из списка взял; назван ли он в задаче — в праве. */
  take(by: string, at: Timestamp): Result<void, ClosedError | LateError> {
    return this.change(at, (draft, emit) => {
      const free = pendingFor(draft, by);
      if (!free.ok) return free;
      const { assignee } = draft;
      if (assignee) {
        return TaskErrors.TAKEN.err({ assigneeId: assignee.personId });
      }
      draft.state = 'active';
      draft.assignee = { personId: by, how: 'taken', at };
      emit(TaskEvents.taken.make(nextRecord(draft, by, at)));
      return ok();
    });
  }

  /**
   * Другие люди вместо прежних, вместе с прежними отказами. Те же самые — не
   * перемена: повтор не снимет взявшего, пока никто из списка не отказался.
   * После отказа тот же список зовёт отказавшегося снова, и это перемена.
   */
  assign(
    { reason, ...said }: AssignTask,
    by: string,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const open = openOf(draft);
      if (!open.ok) return open;
      const named = saidPeople(said);
      const { assignee, people } = draft;
      const same = named.personIds
        ? isSameSet(named.personIds, inForce(draft))
        : named.assigneeId === assignee?.personId;
      if (same) return TaskErrors.NOTHING_CHANGED.err();
      const was = {
        ...(assignee && { assigneeId: assignee.personId }),
        ...(people && { personIds: inForce(draft) }),
      };
      const known = new Set([by, ...inForce(draft), ...namedIn(was)]);
      const next = standing(named, at);
      draft.state = next.state;
      draft.assignee = next.assignee;
      draft.people = next.people;
      const record = nextRecord(draft, by, at);
      emit(TaskEvents.assigned.make({ ...record, ...named, reason, was }));
      const called = namedIn(named).filter((id) => !known.has(id));
      for (const notice of openedTo(called, draft, ownerApp)) emit(notice);
      return ok();
    });
  }

  /** `words` — что сделано; в событие не идут: оттуда их было бы не стереть. */
  complete(
    by: PersonAuthor,
    at: Timestamp,
    ownerApp?: string,
    words?: string,
  ): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const more = words === undefined ? {} : { words: { text: words, at } };
      const said = closeAs(draft, 'done', by, at, more);
      if (!said.ok) return said;
      emit(TaskEvents.completed.make(said.value));
      for (const notice of settledOf(draft, ownerApp)) emit(notice);
      return ok();
    });
  }

  /** Он ли закрыл; чем — не важно. */
  isClosedBy(personId: string): boolean {
    return this.state.closed?.by === personId;
  }

  /** Выполнил ли её человек: иначе слов у неё не бывает. */
  ensureDone(): Result<void, NotDoneError> {
    const done = doneOf(this.state);
    return done.ok ? ok() : done;
  }

  /**
   * Сказать, что сделано, или исправить сказанное: прежние слова — рядом, а
   * стёртые не возвращаются. Записи истории нет: из неё слова не стереть.
   */
  sayWords(
    text: string,
    at: Timestamp,
  ): Result<void, NotDoneError | SameError> {
    return this.change(at, (draft) => {
      const done = doneOf(draft);
      if (!done.ok) return done;
      const { words } = done.value;
      if (words?.text === text) return TaskErrors.NOTHING_CHANGED.err();
      done.value.words = words ? reworded(words, text, at) : { text, at };
      delete done.value.wordsErasedAt;
      return ok();
    });
  }

  /** Стереть слова вместе с прежними; нет их — ничего не меняется. */
  eraseWords(at: Timestamp): Result<void, NotDoneError> {
    const now = doneOf(this.state);
    if (!now.ok) return now;
    if (now.value.words === undefined) return ok();
    return this.change(at, (draft) => {
      const done = doneOf(draft);
      if (!done.ok) return done;
      delete done.value.words;
      done.value.wordsErasedAt = at;
      return ok();
    });
  }

  /** Остался в списке кто-то ещё — задача ждёт его; никого — закрыта. */
  decline(
    reason: string,
    by: string,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError | LateError> {
    return this.change(at, (draft, emit) => {
      const free = pendingFor(draft, by);
      if (!free.ok) return free;
      const { assignee, people = [] } = draft;
      if (assignee && assignee.personId !== by) {
        return TaskErrors.TAKEN.err({ assigneeId: assignee.personId });
      }
      for (const person of people) {
        if (person.personId === by) person.declinedAt = at;
      }
      if (inForce(draft).length > 0) {
        draft.state = 'waiting';
        draft.assignee = undefined;
        const record = nextRecord(draft, by, at);
        emit(TaskEvents.declined.make({ ...record, reason, waits: true }));
        const { authorId } = draft;
        if (ownerApp !== undefined && authorId !== undefined) {
          const about = { ...noticeOf(draft, ownerApp), personId: by };
          emit(TaskNoticeEvents.refused.make({ ...about, authorId }));
        }
        return ok();
      }
      const said = closeAs(draft, 'declined', by, at, { reason });
      if (!said.ok) return said;
      emit(TaskEvents.declined.make({ ...said.value, reason }));
      for (const notice of settledOf(draft, ownerApp)) emit(notice);
      return ok();
    });
  }

  cancel(
    reason: string,
    by: PersonAuthor,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const said = closeAs(draft, 'cancelled', by, at, { reason });
      if (!said.ok) return said;
      emit(TaskEvents.cancelled.make({ ...said.value, reason }));
      for (const notice of settledOf(draft, ownerApp)) emit(notice);
      return ok();
    });
  }

  /** Стала целью с этим id; люди остаются в ней. Саму цель заводит операция. */
  become(
    projectId: string,
    by: string,
    at: Timestamp,
    ownerApp?: string,
  ): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const said = closeAs(draft, 'became', by, at, { projectId });
      if (!said.ok) return said;
      emit(TaskEvents.became.make({ ...said.value, projectId }));
      for (const notice of settledOf(draft, ownerApp)) emit(notice);
      return ok();
    });
  }

  /** Кого из названных приложением в его задаче ещё не было, по разу. */
  newcomers(personIds: readonly string[]): string[] {
    const known = new Set(inForce(this.state));
    return [...new Set(personIds)].filter((id) => !known.has(id));
  }

  /**
   * Приложение назвало свою задачу снова: стало как сказано, не названное
   * снято; «ждёт с» — прежнее. Всё так и было — не перемена.
   */
  restate(
    said: RestateTask,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    return this.change(at, (draft, emit) => {
      const app = appOf(draft);
      const open = openOf(draft);
      if (!open.ok) return open;
      const { goal = null, wasGoal, due = null, expiresAt = null } = said;
      const { polisId, text, refs } = said;
      const personIds = [...new Set(said.personIds)];
      const listed = inForce(draft);
      const called = said.quiet ? [] : this.newcomers(personIds);
      // То же по смыслу кладём тем же значением: `renewal` сличает как есть.
      const news = renewal(
        { polisId, goal, text, refs, due, expiresAt, personIds },
        {
          polisId: draft.polisId,
          goal: draft.goalId === goal?.projectId ? goal : wasGoal,
          text: draft.text,
          refs: isSameRefs(app.refs, refs) ? refs : app.refs,
          due: draft.due ?? null,
          expiresAt: app.expiresAt ?? null,
          personIds: isSameSet(listed, personIds) ? personIds : listed,
        },
      );
      if (!news) return TaskErrors.NOTHING_CHANGED.err();
      draft.polisId = polisId;
      draft.goalId = goal?.projectId;
      draft.text = text;
      draft.due = due ?? undefined;
      draft.people = personIds.map((personId) => ({ personId }));
      app.refs = refs;
      app.expiresAt = expiresAt ?? undefined;
      const record = nextRecord(draft, { app: app.name }, at);
      const { changed, was } = news;
      emit(TaskEvents.appChanged.make({ ...record, ...changed, was }));
      for (const notice of openedTo(called, draft, app.name)) emit(notice);
      return ok();
    });
  }

  /** Приложение закрывает свою задачу. */
  close(outcome: Outcome, at: Timestamp): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const { name } = appOf(draft);
      const said = closeAs(draft, outcome, { app: name }, at);
      if (!said.ok) return said;
      emit(TaskEvents.appClosed.make({ ...said.value, outcome }));
      for (const notice of settledOf(draft, name)) emit(notice);
      return ok();
    });
  }

  /** Задача сейчас — для ответов. */
  details() {
    const {
      uuid,
      polisId,
      goalId,
      text,
      due,
      authorId,
      app,
      assignee,
      people,
      state,
      closed,
      createdAt,
      happened,
    } = this.state;
    return {
      ...{ taskId: uuid, polisId, goalId, text, due },
      ...{ authorId, assignee, people, state },
      since: createdAt,
      ...(happened && { happened }),
      ...(app && {
        app: {
          ...{ name: app.name, kind: app.kind, key: app.key, refs: app.refs },
          since: this.waitsSince,
          ...(app.expiresAt !== undefined && { expiresAt: app.expiresAt }),
        },
      }),
      closed: closed && endingOf(closed),
    };
  }

  /** Все, кого называет задача; повторы возможны. */
  peopleIds(): readonly string[] {
    const { authorId, assignee, people = [], closed } = this.state;
    return [
      ...(authorId ? [authorId] : []),
      ...(assignee ? [assignee.personId] : []),
      ...people.map(({ personId }) => personId),
      ...(closed?.by ? [closed.by] : []),
    ];
  }
}
