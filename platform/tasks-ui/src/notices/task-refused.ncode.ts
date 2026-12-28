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
import type { TaskRefusedNotificationDef } from './task-refused.notification';

type Note = typeof TaskRefusedNotificationDef;

export class TaskRefusedNotificationCode extends NotificationCode<Note> {
  override async load({
    payload: { taskId, personId, authorId },
    place,
    read,
  }: NotificationLoadContext<Note>): Promise<
    Result<NotificationDataOf<Note>, DomainError>
  > {
    const found = await read(ExternalGetTaskUcDef, { taskId });
    if (!found.ok) return found;
    const { text, closed, assignee, people = [] } = found.value;
    const waits = closed === undefined && assignee === undefined;
    const refused = people.find(
      ({ person, declinedAt }) =>
        person.personId === personId && declinedAt !== undefined,
    );
    if (!waits || refused === undefined || personId === authorId) {
      return NoticeErrors.OUTDATED.err();
    }
    const words = new TaskWords({ ...place, personId: authorId });
    return ok({ text, who: words.person(refused.person) });
  }

  override links(
    _data: unknown,
    { taskId }: NotificationPayloadOf<Note>,
  ): readonly Address[] {
    return [TaskScreenDef.at({ taskId })];
  }
}
