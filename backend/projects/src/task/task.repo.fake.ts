import { TaskAr, TaskArDef } from '@polis/domain/projects';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { TaskRepo } from './task.repo';

const byDay = (a: TaskAr, b: TaskAr) => a.details().since - b.details().since;

/** Фейк порта `TaskRepo` для тестов UC; выборки сверяет `RepoContract`. */
export class TaskRepoFake
  extends MemoryRepo<TaskAr, StateOf<typeof TaskArDef>>
  implements TaskRepo
{
  constructor() {
    super(TaskArDef, TaskAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);
  findOpenByPerson = async (personId: string) =>
    this.where(() => true)
      .filter((task) => task.doerIds.includes(personId))
      .toSorted(byDay);
  findOpenByApp = async (app: string, kind: string) =>
    this.where(() => true)
      .filter((task) => task.isOpen)
      .filter((task) => task.app?.name === app && task.app.kind === kind)
      .toSorted(byDay);
  findByPolis = async (polisId: string) =>
    this.where((task) => task.polisId === polisId).toSorted(byDay);
}
