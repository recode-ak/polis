import { PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { TaskFields, TaskState, TaskStateText } from './task.state';

/** Что о задаче говорят и сама она, и списки. */
export const TaskSummaryFields = {
  taskId: TaskState.entries.uuid,
  polis: v.pipe(
    v.object({ polisId: TaskFields.polisId, name: F.string('Имя полиса') }),
    v.description('Полис, в «Текущих» которого задача'),
  ),
  text: TaskFields.text,
  due: TaskFields.due,
  author: v.pipe(
    v.optional(PersonVo),
    v.description('Кто поставил; нет — поставил не человек'),
  ),
  state: TaskStateText,
  since: F.timestamp('постановки'),
};
