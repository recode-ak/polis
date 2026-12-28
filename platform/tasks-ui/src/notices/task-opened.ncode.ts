import { ExternalGetTaskUcDef } from '@polis/domain/projects/contract';
import { CoreErrors, type DomainError, ok, type Result } from 'dmg-core';
import type { Logger } from 'dmg-core/app';
import {
  type Address,
  NotificationCode,
  type NotificationDataOf,
  type NotificationLoadContext,
  type NotificationPayloadOf,
} from 'dmg-ui';
import { MyTasksScreenDef } from '../my-tasks/my-tasks.screen';
import { stillWaits } from '../still-waits';
import { TaskScreenDef } from '../task/task.screen';
import { TaskCard } from '../task-card';
import { TaskWords } from '../words/task-words';
import type { TaskOpenedNotificationDef } from './task-opened.notification';

type Note = typeof TaskOpenedNotificationDef;
type Loaded = Result<NotificationDataOf<Note> | undefined, DomainError>;

/** Прочесть не вышло, а задача есть: незнакомый отказ этого не отрицает. */
const UNREAD: ReadonlySet<string> = new Set([
  CoreErrors.SERVICE_UNAVAILABLE.code,
  CoreErrors.SERVICE_REFUSED.code,
]);

export class TaskOpenedNotificationCode extends NotificationCode<Note> {
  constructor(private readonly logger: Logger) {
    super();
  }

  /** Не прочлась — сказать без слов: иначе о задаче человек не узнает. */
  override async load({
    payload: { taskId, personId },
    place,
    read,
    plugs,
  }: NotificationLoadContext<Note>): Promise<Loaded> {
    const found = await read(ExternalGetTaskUcDef, { taskId });
    if (!found.ok) {
      return UNREAD.has(found.error.code)
        ? ok({ facts: [], many: false })
        : found;
    }
    const task = found.value;
    if (!stillWaits(task, personId)) return ok(undefined);
    const { app, text, assignee, people = [] } = task;
    if (app === undefined) {
      const words = new TaskWords({ timeZone: place.timeZone, personId });
      const many = assignee === undefined && people.length > 1;
      return ok({ line: text, facts: words.brief(task), many });
    }
    const card = await TaskCard.of(app, plugs, this.logger);
    if (card === undefined) return ok(undefined);
    const bare = { facts: [], many: false };
    if (card === 'none') return ok({ line: text, ...bare });
    const { notice, title } = card.texts;
    return ok({ line: notice ?? title ?? text, case: card, ...bare });
  }

  override links(
    _data: unknown,
    { taskId, kind }: NotificationPayloadOf<Note>,
  ): readonly Address[] {
    return [
      kind === undefined
        ? TaskScreenDef.at({ taskId })
        : MyTasksScreenDef.at({ task: taskId }),
    ];
  }
}
