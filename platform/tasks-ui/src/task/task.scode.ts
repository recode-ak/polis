import {
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalGetTaskUcDef,
  ProjectErrors,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, type DomainError, err, ok, type Result } from 'dmg-core';
import {
  type ActionSteps,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  ScreenCode,
  type ScreenNote,
} from 'dmg-ui';
import { OwnTasks } from '../own-tasks';
import { actionsOf, taskRole } from '../task-actions';
import type { Subject } from '../tasks-ui.types';
import { shownIf } from '../words/shown-if';
import { stillRunning } from '../words/task-refusals';
import { TaskWords } from '../words/task-words';
import { UnreadErrors, unreadAs } from '../words/unread';
import { TaskScreenDef } from './task.screen';

type Screen = typeof TaskScreenDef;
type Data = DataOf<Screen>;
type At = { readonly params: { readonly taskId: string } };

const { notes } = TaskScreenDef;

/** Не прошло: что сказать над свежим экраном. */
const LATE: Readonly<Record<string, ScreenNote>> = {
  [TaskErrors.CLOSED.code]: notes.closed,
  [TaskErrors.TAKEN.code]: notes.taken,
  [TaskErrors.ALREADY_DECLINED.code]: notes.declined,
  [PolisErrors.OWNER_APP_OTHER.code]: notes.elsewhere,
  [TaskErrors.OF_APP.code]: notes.ofApp,
  [ProjectErrors.BY_PERSON_ONLY.code]: notes.byPerson,
  [CoreErrors.ACCESS_DENIED.code]: notes.notYours,
  [TaskErrors.NOT_DONE.code]: notes.notDone,
  [TaskErrors.NOTHING_CHANGED.code]: notes.same,
  [CoreErrors.REQUEST_CONFLICT.code]: notes.recorded,
  [CoreErrors.SERVICE_UNAVAILABLE.code]: notes.lost,
};

/** Экран остаётся и перечитывается; иной отказ скажет само перечитывание. */
const after = {
  done: ({ params }: At) => TaskScreenDef.at(params),
  caught: ({ params }: At, error: DomainError) => {
    const to = TaskScreenDef.at(params);
    const note = stillRunning(error) ? notes.running : LATE[error.code];
    return note === undefined ? to : { to, note: note.with() };
  },
};

const plain = { command: ({ params }: At) => params, ...after };

/** С тем, что человек написал. */
const written = {
  command: <I extends object>({
    params,
    input,
  }: At & { readonly input: I }) => ({
    ...params,
    ...input,
  }),
  ...after,
};

const unread = (error: DomainError) =>
  err(unreadAs(error, UnreadErrors.TASK_UNREAD));

export class TaskScreenCode extends ScreenCode<Screen, Subject> {
  /** `app` — имя приложения: чужая задача для него — «такой нет». */
  constructor(private readonly app: string) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    take: plain,
    complete: written,
    decline: written,
    declineListed: written,
    cancel: written,
    sayWords: written,
    reviseWords: written,
    eraseWords: plain,
    leave: { done: () => TaskScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    take: shownIf((data: Data) => actionsOf(data).take),
    complete: shownIf((data: Data) => actionsOf(data).complete),
    decline: shownIf((data: Data) => actionsOf(data).declineCloses),
    declineListed: shownIf((data: Data) => {
      const { decline, declineCloses } = actionsOf(data);
      return decline && !declineCloses;
    }),
    cancel: shownIf((data: Data) => actionsOf(data).cancel),
    sayWords: shownIf((data: Data) => actionsOf(data).sayWords),
    reviseWords: shownIf((data: Data) => actionsOf(data).reviseWords),
    eraseWords: shownIf((data: Data) => actionsOf(data).eraseWords),
  };

  override async load({
    params,
    read,
    context,
  }: LoadContext<Screen, Subject>): Promise<Result<Data, DomainError>> {
    const [found, polises] = await Promise.all([
      read(ExternalGetTaskUcDef, params),
      read(ExternalListPolisesUcDef, {}),
    ]);
    if (!found.ok) return unread(found.error);
    if (!polises.ok) return unread(polises.error);
    const task = found.value;
    if (!new OwnTasks(this.app, polises.value).has(task)) {
      return TaskErrors.NOT_FOUND.err(params);
    }
    const personId = context.subject?.uuid;
    const words = new TaskWords({ timeZone: context.timeZone, personId });
    return ok({
      text: task.text,
      state: words.state(task),
      facts: words.facts(task),
      vacant: task.vacant,
      erased: task.closed?.wordsErasedAt !== undefined,
      ...taskRole(task, personId),
    });
  }
}
