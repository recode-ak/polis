import { TaskAr, TaskArDef } from '@polis/domain/projects';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { TaskRepo } from './task.repo';

/** Фейк порта `TaskRepo` для тестов UC; выборки сверяет `RepoContract`. */
export class TaskRepoFake
  extends MemoryRepo<TaskAr, StateOf<typeof TaskArDef>>
  implements TaskRepo
{
  constructor() {
    super(TaskArDef, TaskAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);
  findOpenByAssignee = async (personId: string) =>
    this.where(({ assignee }) => assignee.personId === personId)
      .filter((task) => task.isOpen)
      .toSorted((a, b) => a.details().since - b.details().since);
}
