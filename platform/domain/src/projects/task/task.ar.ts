import { nextRecord, type Words } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  type EventsOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { TaskErrors } from './task.errors';
import { TaskEvents } from './task.events';
import { TaskState } from './task.state';

export const TaskArDef = AggregateDef.define({
  name: 'task',
  label: 'Задача',
  description:
    'Поручение человеку в «Текущих» полиса или в его цели: что сделать, к какому дню, кто поставил, кто делает и чем кончилось. Каждая перемена — ещё и событие: из них — история. Закрытая не открывается, задачи не удаляются.',
  state: TaskState,
  events: TaskEvents,
  errors: TaskErrors,
});

type TaskEvent = EventsOf<typeof TaskArDef>;
type ClosedError = ErrorOf<typeof TaskErrors.CLOSED>;

/** Цель: в задаче остаётся id, в записи истории — и имя на тот день. */
export type TaskGoal = { readonly projectId: string; readonly name: string };

/** Вход постановки задачи. */
export type CreateTask = {
  readonly uuid: string;
  readonly polisId: string;
  /** Нет — в «Текущие». */
  readonly goal?: TaskGoal;
  readonly text: string;
  readonly due?: string;
  readonly assigneeId: string;
};

/** Куда перемещают и где лежит сейчас; `null` — «Текущие». */
export type MoveTask = {
  readonly goal: TaskGoal | null;
  readonly was: TaskGoal | null;
};

/** Закрыть открытую; возвращает номер, время и автора записи об этом. */
const closeAs = (
  draft: TaskState,
  state: Exclude<TaskState['state'], 'active'>,
  by: string,
  at: Timestamp,
  reason?: string,
): Result<ReturnType<typeof nextRecord>, ClosedError> => {
  if (draft.state !== 'active') {
    return TaskErrors.CLOSED.err({ state: draft.state });
  }
  const said = nextRecord(draft, by, at);
  draft.state = state;
  draft.closed = { record: said.no, by, at, ...(reason && { reason }) };
  return ok(said);
};

/**
 * Чем кончилась — для ответов: номер записи читателю ни к чему, а причина — в
 * том же виде, что у проекта. Исправлять её пока нельзя: день — сама запись.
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

  static create(
    { uuid, assigneeId, goal, ...content }: CreateTask,
    by: string,
    at: Timestamp,
  ): Result<TaskAr, never> {
    const state: TaskState = {
      ...TaskAr.newState(uuid, at),
      ...content,
      ...(goal && { goalId: goal.projectId }),
      authorId: by,
      assignee: { personId: assigneeId, how: 'assigned', at },
      state: 'active',
      lastRecord: 0,
    };
    const created = {
      ...nextRecord(state, by, at),
      ...content,
      ...(goal && { goal }),
      assigneeId,
    };
    return ok(new TaskAr(state, [TaskEvents.created.make(created)]));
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

  get authorId(): string {
    return this.state.authorId;
  }

  get isOpen(): boolean {
    return this.state.state === 'active';
  }

  isAssignedTo(personId: string): boolean {
    return this.state.assignee.personId === personId;
  }

  /** В цель того же полиса или в «Текущие»; люди и срок прежние. */
  move(
    { goal, was }: MoveTask,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError | ErrorOf<typeof TaskErrors.NOTHING_CHANGED>> {
    return this.change(at, (draft, emit) => {
      if (draft.state !== 'active') {
        return TaskErrors.CLOSED.err({ state: draft.state });
      }
      if (draft.goalId === goal?.projectId) {
        return TaskErrors.NOTHING_CHANGED.err();
      }
      draft.goalId = goal?.projectId;
      const said = nextRecord(draft, by, at);
      emit(TaskEvents.moved.make({ ...said, goal, was: { goal: was } }));
      return ok();
    });
  }

  complete(by: string, at: Timestamp): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const said = closeAs(draft, 'done', by, at);
      if (!said.ok) return said;
      emit(TaskEvents.completed.make(said.value));
      return ok();
    });
  }

  /** Отказ исполнителя: задача закрыта, а не ждёт другого. */
  decline(
    reason: string,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const said = closeAs(draft, 'declined', by, at, reason);
      if (!said.ok) return said;
      emit(TaskEvents.declined.make({ ...said.value, reason }));
      return ok();
    });
  }

  cancel(reason: string, by: string, at: Timestamp): Result<void, ClosedError> {
    return this.change(at, (draft, emit) => {
      const said = closeAs(draft, 'cancelled', by, at, reason);
      if (!said.ok) return said;
      emit(TaskEvents.cancelled.make({ ...said.value, reason }));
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
      assignee,
      state,
      closed,
    } = this.state;
    return {
      ...{ taskId: uuid, polisId, goalId, text, due },
      ...{ authorId, assignee, state },
      since: this.state.createdAt,
      closed: closed && endingOf(closed),
    };
  }

  /** Все, кого называет задача; повторы возможны. */
  peopleIds(): readonly string[] {
    const { authorId, assignee, closed } = this.state;
    const people = [authorId, assignee.personId];
    return closed ? [...people, closed.by] : people;
  }
}
