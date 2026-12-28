import { ProjectAr, ProjectArDef } from '@polis/domain/projects';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { ProjectRepo } from './project.repo';

/** Фейк порта `ProjectRepo` для тестов UC; выборки сверяет `RepoContract`. */
export class ProjectRepoFake
  extends MemoryRepo<ProjectAr, StateOf<typeof ProjectArDef>>
  implements ProjectRepo
{
  constructor() {
    super(ProjectArDef, ProjectAr.restore);
  }

  /** По одной: что пачка пишется целиком или никак, сверяет тест хранилища. */
  saveAll = async (projects: readonly ProjectAr[]) => {
    for (const project of projects) await this.save(project);
  };
  findById = async (uuid: string) => this.restored(uuid);
  findByIds = async (uuids: readonly string[]) =>
    this.where(({ uuid }) => uuids.includes(uuid));
  findAll = async () => this.where(() => true);
  findByPolis = async (polisId: string) =>
    this.where((project) => project.polisId === polisId);
}
