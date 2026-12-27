import { ExternalListPersonTasksUcDef } from '@polis/domain/projects/contract';
import { type DomainError, type OutputOf, ok, type Result } from 'dmg-core';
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

/** `app` — имя приложения: чужие задачи здесь ни показать, ни решить. */
export class MyTasksScreenCode extends ScreenCode<Screen, Subject> {
  constructor(private readonly app: string) {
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
    authored: { done: () => AuthoredTasksScreenDef.at({}) },
    leave: { done: () => MyTasksScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    open: shownIf(
      ({ card }: Data) => card?.kind === 'plain' && card.errandId !== undefined,
    ),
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
    if (personId === undefined) return ok({ total: 0, page: 0, more: false });
    const found = await read(ExternalListPersonTasksUcDef, { personId });
    if (!found.ok) return found;

    const waiting = found.value.filter(
      ({ app }) => app === undefined || app.name === this.app,
    );
    waiting.sort((a, b) => waitsFrom(a) - waitsFrom(b));
    const asked = waiting.findIndex((task) =>
      MyTasksScreenCode.is(task, params),
    );
    const words = new TaskWords({ timeZone: context.timeZone, personId });
    const show = async (tasks: readonly Task[]) => {
      const cards = await Promise.all(
        tasks.map(async (task) => ({
          task,
          card: await MyTasksScreenCode.card(task, words, plugs),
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
    const last = Math.max(shown.length - 1, 0);
    const page = at >= 0 ? at : Math.min(params.page ?? 0, last);
    const card = shown[page]?.card;
    return ok({
      total: shown.length,
      page,
      more: waiting.length > seen + (asked >= seen ? 1 : 0),
      ...(card === undefined ? {} : { card }),
    });
  }

  /** Та ли это задача, на которую ведёт адрес. */
  private static is(
    { taskId, app }: Task,
    { task, kind, key }: ParamsOf<Screen>,
  ): boolean {
    if (task !== undefined) return taskId === task;
    return key !== undefined && app?.kind === kind && app?.key === key;
  }

  private static async card(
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
    const card = await TaskCard.of(app, plugs);
    if (card === 'none') return { kind: 'plain', waits, text, facts: [] };
    return card && { kind: 'case', waits, case: card };
  }
}
