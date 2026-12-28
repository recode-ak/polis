import type { ExternalGetTaskUcDef } from '@polis/domain/projects/contract';
import type { OutputOf } from 'dmg-core';
import { clip } from './clip';
import { DayWords } from './day-words';
import type { TaskFactVo } from './fact';
import { joinNames } from './names';

/** Задача, как её отдаёт `getTask` и `listAuthoredTasks`. */
export type Task = OutputOf<typeof ExternalGetTaskUcDef>;
/** Задача, как её отдаёт и `listPersonTasks`. */
export type TaskSummary = Pick<
  Task,
  'taskId' | 'polis' | 'goal' | 'text' | 'due' | 'author' | 'since' | 'app'
>;
type Person = NonNullable<Task['author']>;

/** Что известно тому, кто читает: кто он сам и в каком поясе живёт. */
export type Reader = {
  readonly timeZone: string;
  readonly personId?: string | undefined;
};

/**
 * Знаков причины и слов о сделанном на экране поручения и в уведомлении;
 * столько же экран даёт написать.
 */
export const MAX_REASON = 1000;

/** Слова закрытой задачи: сама по себе и строкой списка. */
const CLOSED: Readonly<Record<string, string>> = {
  done: 'Выполнена',
  declined: 'Отказались',
  cancelled: 'Отменена',
  expired: 'Истекла',
  became: 'Стала целью',
};

/** Слова о задаче для одного читателя: себя он видит как «ты». */
export class TaskWords {
  private readonly days: DayWords;

  constructor(private readonly reader: Reader) {
    this.days = new DayWords(reader);
  }

  /** Имя; сам читатель — «ты». */
  person({ personId, name }: Person): string {
    if (personId === this.reader.personId) return 'ты';
    return name ?? 'имя неизвестно';
  }

  /** От кого, где, к какому дню — для списка. */
  errand(task: TaskSummary): TaskFactVo[] {
    return [...this.from(task), ...this.place(task)];
  }

  /** «Ждёт: с 24 дек.»: у задачи приложения — с дня, который назвало оно. */
  waits({ app, since }: TaskSummary): TaskFactVo {
    const at = this.days.moment(app?.since ?? since);
    return { label: 'Ждёт', text: `с ${at}` };
  }

  /** Всё о поручении: люди, место, срок, чем кончилось. */
  facts(task: Task): TaskFactVo[] {
    const { assignee, closed } = task;
    return [
      ...this.from(task),
      ...(assignee === undefined
        ? this.offered(task)
        : [
            {
              label: 'Делает',
              text: `${this.person(assignee.person)}${assignee.left ? ' (уже не здесь)' : ''}`,
            },
          ]),
      ...this.place(task),
      ...(closed === undefined ? [] : this.closing(closed)),
    ];
  }

  /** От кого и к какому дню — в уведомлении. */
  brief(task: TaskSummary): TaskFactVo[] {
    return [...this.from(task), ...this.due(task)];
  }

  /** Почему закрыли, если причину назвали. */
  reason({ closed }: Pick<Task, 'closed'>): TaskFactVo[] {
    const said = closed?.reason;
    return said === undefined
      ? []
      : [{ label: 'Причина', text: clip(said.text, MAX_REASON) }];
  }

  /** Что сделано, если закрывший сказал; прежних слов не показываем. */
  done({ closed }: Pick<Task, 'closed'>): TaskFactVo[] {
    const said = closed?.words;
    return said === undefined
      ? []
      : [{ label: 'Сделано', text: clip(said.text, MAX_REASON) }];
  }

  /** Состояние одним-двумя словами: «В работе», «Выполнена». */
  state({ state, closed, assignee, app }: Task): string {
    if (closed !== undefined) return CLOSED[state] ?? 'Закрыта';
    if (app !== undefined) return 'Открыта';
    return assignee === undefined ? 'Ждёт, кто возьмёт' : 'В работе';
  }

  /** Хвост строки в списке своих поручений: кто делает и к какому дню или чем кончилось. */
  outcome(task: Task): string {
    const { closed, vacant, assignee, due } = task;
    if (closed !== undefined) {
      const words = this.state(task).toLowerCase();
      const { reason } = closed;
      return reason === undefined
        ? words
        : `${words}: «${clip(reason.text, 80)}»`;
    }
    const till = due === undefined ? '' : `, до ${this.days.day(due)}`;
    if (vacant) return `делать некому${till}`;
    return assignee === undefined
      ? `ждёт, кто возьмёт${till}`
      : `делает ${this.person(assignee.person)}${till}`;
  }

  private from({ author }: TaskSummary): TaskFactVo[] {
    return author === undefined
      ? []
      : [{ label: 'От кого', text: this.person(author) }];
  }

  private place(task: TaskSummary): TaskFactVo[] {
    const { polis, goal } = task;
    const inside = goal === undefined ? '' : ` · цель «${goal.name}»`;
    return [
      { label: 'Где', text: `${polis.name}${inside}` },
      ...this.due(task),
    ];
  }

  private due({ due }: TaskSummary): TaskFactVo[] {
    return due === undefined
      ? []
      : [{ label: 'Срок', text: this.days.day(due) }];
  }

  private offered({ people = [] }: Task): TaskFactVo[] {
    if (people.length === 0) return [];
    const names = people.map(
      ({ person, declinedAt }) =>
        `${this.person(person)}${declinedAt === undefined ? '' : ' (не берётся)'}`,
    );
    return [{ label: 'Предложено', text: joinNames(names) }];
  }

  private closing(closed: NonNullable<Task['closed']>): TaskFactVo[] {
    const by = closed.by === undefined ? '' : `, ${this.person(closed.by)}`;
    const day = this.days.moment(closed.at);
    return [
      { label: 'Закрыта', text: `${day}${by}` },
      ...this.reason({ closed }),
      ...this.done({ closed }),
    ];
  }
}
