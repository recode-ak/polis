import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListAuthoredTasksUcDef } from '@polis/domain/projects/contract';
import { type DomainError, ok, type Result } from 'dmg-core';
import {
  type ActionSteps,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  ScreenCode,
} from 'dmg-ui';
import { NewTaskScreenDef } from '../new-task/new-task.screen';
import { OwnTasks } from '../own-tasks';
import { TaskScreenDef } from '../task/task.screen';
import type { Subject } from '../tasks-ui.types';
import { clip } from '../words/clip';
import { pageOf } from '../words/page';
import { shownIf } from '../words/shown-if';
import { type Task, TaskWords } from '../words/task-words';
import { AuthoredTasksScreenDef } from './authored-tasks.screen';

type Screen = typeof AuthoredTasksScreenDef;
type Data = DataOf<Screen>;

/** Знаков поручения в строке списка. */
const MAX_LABEL = 80;

/** Открытые — давние выше, закрытые за ними — свежие выше. */
const inOrder = (tasks: readonly Task[]) => {
  const open = tasks.filter(({ closed }) => closed === undefined);
  const closed = tasks.filter((task) => task.closed !== undefined);
  open.sort((a, b) => a.since - b.since);
  closed.sort((a, b) => (b.closed?.at ?? 0) - (a.closed?.at ?? 0));
  return {
    all: [...open, ...closed],
    open: open.length,
    closed: closed.length,
  };
};

export class AuthoredTasksScreenCode extends ScreenCode<Screen, Subject> {
  /** `app` — имя приложения: поручения чужих полисов здесь не показаны. */
  constructor(private readonly app: string) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    open: { done: ({ input }) => TaskScreenDef.at(input) },
    previous: {
      done: ({ data }) => AuthoredTasksScreenDef.at({ page: data.page - 1 }),
    },
    next: {
      done: ({ data }) => AuthoredTasksScreenDef.at({ page: data.page + 1 }),
    },
    give: { done: () => NewTaskScreenDef.at({}) },
    leave: { done: () => AuthoredTasksScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    open: shownIf(({ tasks }: Data) => tasks.length > 0),
    previous: shownIf(({ page }: Data) => page > 0),
    next: shownIf(({ page, last }: Data) => page < last),
  };

  override async load({
    params,
    read,
    context,
  }: LoadContext<Screen, Subject>): Promise<Result<Data, DomainError>> {
    const personId = context.subject?.uuid;
    if (personId === undefined) {
      return ok({ opened: 0, closed: 0, page: 0, last: 0, tasks: [] });
    }
    const [found, polises] = await Promise.all([
      read(ExternalListAuthoredTasksUcDef, { personId }),
      read(ExternalListPolisesUcDef, {}),
    ]);
    if (!found.ok) return found;
    if (!polises.ok) return polises;
    const own = new OwnTasks(this.app, polises.value);
    const { all, open, closed } = inOrder(
      found.value.filter((task) => own.has(task)),
    );
    const { rows, page, last } = pageOf(all, params.page);
    const words = new TaskWords({ timeZone: context.timeZone, personId });
    return ok({
      opened: open,
      closed,
      page,
      last,
      tasks: rows.map((task) => {
        const label = clip(task.text, MAX_LABEL);
        const line = `${label} — ${words.outcome(task)}`;
        return { taskId: task.taskId, label, line };
      }),
    });
  }
}
