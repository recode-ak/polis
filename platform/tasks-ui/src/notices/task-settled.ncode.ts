import { ExternalGetTaskUcDef } from '@polis/domain/projects/contract';
import { type DomainError, ok, type Result } from 'dmg-core';
import {
  type Address,
  NotificationCode,
  type NotificationDataOf,
  type NotificationLoadContext,
  type NotificationPayloadOf,
} from 'dmg-ui';
import { TaskScreenDef } from '../task/task.screen';
import { TaskWords } from '../words/task-words';
import { NoticeErrors } from './notice.errors';
import type { TaskSettledNotificationDef } from './task-settled.notification';

type Note = typeof TaskSettledNotificationDef;

/** О чём автору говорят; об отмене и о цели он знает или увидит в списке. */
const HEADS: Readonly<Record<string, string>> = {
  done: 'Выполнено',
  declined: 'Отказались',
};

export class TaskSettledNotificationCode extends NotificationCode<Note> {
  override async load({
    payload: { taskId, authorId },
    place,
    read,
  }: NotificationLoadContext<Note>): Promise<
    Result<NotificationDataOf<Note>, DomainError>
  > {
    const found = await read(ExternalGetTaskUcDef, { taskId });
    if (!found.ok) return found;
    const { text, state, closed } = found.value;
    const head = HEADS[state];
    const by = closed?.by;
    if (head === undefined || by === undefined || by.personId === authorId) {
      return NoticeErrors.OUTDATED.err();
    }
    const words = new TaskWords({ ...place, personId: authorId });
    return ok({
      head,
      text,
      facts: [
        { label: 'Кто', text: words.person(by) },
        ...words.reason(found.value),
        ...words.done(found.value),
      ],
    });
  }

  override links(
    _data: unknown,
    { taskId }: NotificationPayloadOf<Note>,
  ): readonly Address[] {
    return [TaskScreenDef.at({ taskId })];
  }
}
