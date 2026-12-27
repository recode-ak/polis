import { TaskAr, TaskArDef } from '@polis/domain/projects';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { TaskRepo } from './task.repo';

const byDay = (a: TaskAr, b: TaskAr) => a.waitsSince - b.waitsSince;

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
  findOpenByApp = async (app: string, kind?: string) =>
    this.where(() => true)
      .filter((task) => task.isOpen && task.app?.name === app)
      .filter((task) => kind === undefined || task.app?.kind === kind)
      .toSorted(byDay);
  findByAuthor = async (personId: string) =>
    this.where((task) => task.authorId === personId).toSorted(byDay);
  findByPolis = async (polisId: string) =>
    this.where((task) => task.polisId === polisId).toSorted(byDay);
}
