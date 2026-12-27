import { PolisErrors } from '@polis/domain/polis/contract';
import {
  ExternalGetTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { type DomainError, ok, type Result } from 'dmg-core';
import {
  type ActionSteps,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  ScreenCode,
  type ScreenNote,
} from 'dmg-ui';
import type { Subject } from '../tasks-ui.types';
import { shownIf } from '../words/shown-if';
import { taskRole } from '../words/task-role';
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

export class TaskScreenCode extends ScreenCode<Screen, Subject> {
  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    take: { command: ({ params }) => params, ...after },
    complete: { command: ({ params }) => params, ...after },
    decline: {
      command: ({ params, input }) => ({ ...params, ...input }),
      ...after,
    },
    cancel: {
      command: ({ params, input }) => ({ ...params, ...input }),
      ...after,
    },
    leave: { done: () => TaskScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    take: shownIf(({ asked }: Data) => asked),
    complete: shownIf(({ does }: Data) => does),
    decline: shownIf(({ does, asked }: Data) => does || asked),
    cancel: shownIf(({ gave }: Data) => gave),
  };

  override async load({
    params,
    read,
    context,
  }: LoadContext<Screen, Subject>): Promise<Result<Data, DomainError>> {
    const found = await read(ExternalGetTaskUcDef, params);
    if (!found.ok) return found;
    const task = found.value;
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
