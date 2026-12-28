import type { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import type { OutputOf } from 'dmg-core';
import type { TaskSummary } from './words/task-words';

/** Какая задача нужна: по id или та, что приложение открыло под этим ключом. */
export type TaskAddress =
  | { readonly taskId: string }
  | { readonly kind: string; readonly key: string };

type Owned = Pick<TaskSummary, 'app' | 'polis'>;
type Waiting = Owned & Pick<TaskSummary, 'taskId' | 'since'>;
type OfApp = { readonly app: NonNullable<TaskSummary['app']> };

/** С какого дня ждёт: у задачи приложения — с названного им. */
const waitsFrom = ({ app, since }: Waiting) => app?.since ?? since;

/**
 * Свои задачи приложения: которые открыло оно само, в любом полисе, и
 * поручения людей там, где оно хозяин. Полис без хозяина — ничей. `polises` —
 * ответ `listPolises`.
 */
export class OwnTasks {
  private readonly polises: ReadonlySet<string>;

  constructor(
    private readonly app: string,
    polises: OutputOf<typeof ExternalListPolisesUcDef>,
  ) {
    this.polises = new Set(
      polises
        .filter(({ ownerApp }) => ownerApp === app)
        .map(({ polisId }) => polisId),
    );
  }

  /** Своя ли; чужую показывать нельзя — отвечай, как о несуществующей. */
  has({ app, polis }: Owned): boolean {
    return app === undefined
      ? this.polises.has(polis.polisId)
      : app.name === this.app;
  }

  /** Свои из ответа `listPersonTasks`, дольше ждущие первыми. */
  waiting<T extends Waiting>(tasks: readonly T[]): T[] {
    return tasks
      .filter((task) => this.has(task))
      .sort((a, b) => waitsFrom(a) - waitsFrom(b));
  }

  /** Они же порознь: задачи приложения и поручения людей. */
  apart<T extends Waiting>(
    tasks: readonly T[],
  ): { ofApp: (T & OfApp)[]; errands: T[] } {
    const all = this.waiting(tasks);
    return {
      ofApp: all.filter((task): task is T & OfApp => task.app !== undefined),
      errands: all.filter(({ app }) => app === undefined),
    };
  }

  /**
   * Задача по адресу; нет — человека она больше не ждёт. Чужая отвечает так
   * же, и другую вместо неё не показывай: человек решит не ту.
   */
  find<T extends Waiting>(tasks: readonly T[], at: TaskAddress): T | undefined {
    return tasks.find(
      (task) =>
        this.has(task) &&
        ('taskId' in at
          ? task.taskId === at.taskId
          : task.app?.kind === at.kind && task.app.key === at.key),
    );
  }
}
