import {
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalGetTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, type DomainError, ok, type Result } from 'dmg-core';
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
import { TaskWords } from '../words/task-words';
import { TaskScreenDef } from './task.screen';

type Screen = typeof TaskScreenDef;
type Data = DataOf<Screen>;
type At = { readonly params: { readonly taskId: string } };

const { notes } = TaskScreenDef;

/** Опередили: что сказать над свежим экраном. */
const LATE: Readonly<Record<string, ScreenNote>> = {
  [TaskErrors.CLOSED.code]: notes.closed,
  [TaskErrors.TAKEN.code]: notes.taken,
  [TaskErrors.ALREADY_DECLINED.code]: notes.declined,
  [PolisErrors.OWNER_APP_OTHER.code]: notes.elsewhere,
  [TaskErrors.OF_APP.code]: notes.ofApp,
  [CoreErrors.ACCESS_DENIED.code]: notes.notYours,
};

/** Экран остаётся и перечитывается; иной отказ скажет само перечитывание. */
const after = {
  done: ({ params }: At) => TaskScreenDef.at(params),
  caught: ({ params }: At, { code }: DomainError) => {
    const to = TaskScreenDef.at(params);
    const note = LATE[code];
    return note === undefined ? to : { to, note: note.with() };
  },
};

const withReason = {
  command: ({
    params,
    input,
  }: At & { readonly input: { reason: string } }) => ({
    ...params,
    ...input,
  }),
  ...after,
};

export class TaskScreenCode extends ScreenCode<Screen, Subject> {
  /** `app` — имя приложения: чужая задача для него — «такой нет». */
  constructor(private readonly app: string) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    take: { command: ({ params }) => params, ...after },
    complete: { command: ({ params }) => params, ...after },
    decline: withReason,
    declineListed: withReason,
    cancel: withReason,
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
    if (!found.ok) return found;
    if (!polises.ok) return polises;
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
      ...taskRole(task, personId),
    });
  }
}
