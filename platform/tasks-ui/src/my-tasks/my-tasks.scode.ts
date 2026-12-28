import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListPersonTasksUcDef } from '@polis/domain/projects/contract';
import { type DomainError, type OutputOf, ok, type Result } from 'dmg-core';
import type { Logger } from 'dmg-core/app';
import {
  type ActionSteps,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  type ParamsOf,
  type PlugsPort,
  ScreenCode,
} from 'dmg-ui';
import { AuthoredTasksScreenDef } from '../authored-tasks/authored-tasks.screen';
import { NewTaskScreenDef } from '../new-task/new-task.screen';
import { OwnTasks } from '../own-tasks';
import { TaskScreenDef } from '../task/task.screen';
import { TaskCard } from '../task-card';
import type { Subject } from '../tasks-ui.types';
import { shownIf } from '../words/shown-if';
import { TaskWords } from '../words/task-words';
import { MyTasksScreenDef } from './my-tasks.screen';

type Screen = typeof MyTasksScreenDef;
type Data = DataOf<Screen>;
type Card = NonNullable<Data['card']>;
type Task = OutputOf<typeof ExternalListPersonTasksUcDef>[number];

/** Карточек за один показ: каждая может спрашивать своё приложение. */
const MAX_CARDS = 20;

/** С каких номеров начинаются пачки карточек. */
const pageStarts = (count: number) =>
  Array.from({ length: Math.ceil(count / MAX_CARDS) }, (_, i) => i * MAX_CARDS);

/** С какого дня ждёт: у задачи приложения — с названного им. */
const waitsFrom = ({ app, since }: Task) => app?.since ?? since;

const NOTHING = { total: 0, page: 0, gone: false, more: false };

export class MyTasksScreenCode extends ScreenCode<Screen, Subject> {
  /** `app` — имя приложения: чужие задачи здесь ни показать, ни решить. */
  constructor(
    private readonly own: { readonly app: string; readonly logger: Logger },
  ) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    open: {
      done: ({ data: { card } }) => {
        if (card?.kind !== 'plain' || card.errandId === undefined) {
          throw new Error('myTasks: открывать нечего, кнопка скрыта');
        }
        return TaskScreenDef.at({ taskId: card.errandId });
      },
    },
    previous: {
      done: ({ data }) => MyTasksScreenDef.at({ page: data.page - 1 }),
    },
    next: { done: ({ data }) => MyTasksScreenDef.at({ page: data.page + 1 }) },
    all: { done: () => MyTasksScreenDef.at({}) },
    give: { done: () => NewTaskScreenDef.at({}) },
    authored: { done: () => AuthoredTasksScreenDef.at({}) },
    leave: { done: () => MyTasksScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    open: shownIf(
      ({ card }: Data) => card?.kind === 'plain' && card.errandId !== undefined,
    ),
    all: shownIf(({ gone }: Data) => gone),
    give: shownIf(({ gone }: Data) => !gone),
    authored: shownIf(({ gone }: Data) => !gone),
    previous: shownIf(({ page }: Data) => page > 0),
    next: shownIf(({ page, total }: Data) => page < total - 1),
  };

  override async load({
    params,
    read,
    plugs,
    context,
  }: LoadContext<Screen, Subject>): Promise<Result<Data, DomainError>> {
    const personId = context.subject?.uuid;
    if (personId === undefined) return ok(NOTHING);
    const [found, polises] = await Promise.all([
      read(ExternalListPersonTasksUcDef, { personId }),
      read(ExternalListPolisesUcDef, {}),
    ]);
    if (!found.ok) return found;
    if (!polises.ok) return polises;

    const own = new OwnTasks(this.own.app, polises.value);
    const waiting = found.value.filter((task) => own.has(task));
    waiting.sort((a, b) => waitsFrom(a) - waitsFrom(b));
    const asked = waiting.findIndex((task) =>
      MyTasksScreenCode.is(task, params),
    );
    const words = new TaskWords({ timeZone: context.timeZone, personId });
    const show = async (tasks: readonly Task[]) => {
      const cards = await Promise.all(
        tasks.map(async (task) => ({
          task,
          card: await this.card(task, words, plugs),
        })),
      );
      return cards.flatMap(({ task, card }) =>
        card === undefined ? [] : [{ task, card }],
      );
    };
    let seen = 0;
    let shown: Awaited<ReturnType<typeof show>> = [];
    // Первые бывают уже решены, а закрытие в пути: тогда берём следующие.
    for (const start of pageStarts(waiting.length)) {
      seen = start + MAX_CARDS;
      shown = await show(
        waiting.filter((_, i) => (i >= start && i < seen) || i === asked),
      );
      if (shown.length > 0) break;
    }
    const at = shown.findIndex(({ task }) =>
      MyTasksScreenCode.is(task, params),
    );
    // Другую вместо неё не показываем: человек решит не ту.
    if (at < 0 && MyTasksScreenCode.linked(params)) {
      return ok({ ...NOTHING, gone: true });
    }
    const last = Math.max(shown.length - 1, 0);
    const page = at >= 0 ? at : Math.min(params.page ?? 0, last);
    const card = shown[page]?.card;
    return ok({
      total: shown.length,
      page,
      gone: false,
      more: waiting.length > seen + (asked >= seen ? 1 : 0),
      ...(card === undefined ? {} : { card }),
    });
  }

  /** Ведёт ли адрес на одну задачу. */
  private static linked({ task, kind, key }: ParamsOf<Screen>): boolean {
    return task !== undefined || (kind !== undefined && key !== undefined);
  }

  /** Та ли это задача, на которую ведёт адрес. */
  private static is(
    { taskId, app }: Task,
    { task, kind, key }: ParamsOf<Screen>,
  ): boolean {
    if (task !== undefined) return taskId === task;
    return key !== undefined && app?.kind === kind && app?.key === key;
  }

  private async card(
    task: Task,
    words: TaskWords,
    plugs: PlugsPort,
  ): Promise<Card | undefined> {
    const { app, text, taskId } = task;
    const waits = words.waits(task);
    if (app === undefined) {
      const facts = words.errand(task);
      return { kind: 'plain', waits, text, facts, errandId: taskId };
    }
    const card = await TaskCard.of(app, plugs, this.own.logger);
    if (card === 'none') return { kind: 'plain', waits, text, facts: [] };
    return card && { kind: 'case', waits, case: card };
  }
}
