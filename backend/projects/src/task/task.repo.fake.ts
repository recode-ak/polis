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

  /** По одной: что пачка пишется целиком или никак, сверяет тест хранилища. */
  saveAll = async (tasks: readonly TaskAr[]) => {
    for (const task of tasks) await this.save(task);
  };
  findById = async (uuid: string) => this.restored(uuid);
  findOpenByPerson = async (personId: string) =>
    this.where(() => true)
      .filter((task) => task.doerIds.includes(personId))
      .toSorted(byDay);
  findClosedByAssignee = async (personId: string) =>
    this.where(() => true)
      .filter((task) => !task.isOpen && task.isAssignedTo(personId))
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
  findByPolises = async (polisIds: ReadonlySet<string>) =>
    this.where(({ polisId }) => polisIds.has(polisId)).toSorted(byDay);
  findByIds = async (uuids: ReadonlySet<string>) =>
    this.where(({ uuid }) => uuids.has(uuid)).toSorted(byDay);
  findByGoals = async (goalIds: ReadonlySet<string>) =>
    this.where(() => true)
      .filter(({ goalId }) => goalId !== undefined && goalIds.has(goalId))
      .toSorted(byDay);
}
