import { type Period, WorkAr, WorkArDef } from '@polis/domain/labor';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { WorkRepo } from './work.repo';

/** Фейк порта `WorkRepo`; выборки сверяет тест настоящего хранилища. */
export class WorkRepoFake
  extends MemoryRepo<WorkAr, StateOf<typeof WorkArDef>>
  implements WorkRepo
{
  constructor() {
    super(WorkArDef, WorkAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);

  findByProject = async (
    projectId: string,
    { from = Number.NEGATIVE_INFINITY, to = Number.POSITIVE_INFINITY }: Period,
  ) =>
    this.where((row) => row.projectId === projectId)
      .filter(({ endedAt }) => endedAt >= from && endedAt < to)
      .toSorted((a, b) => b.endedAt - a.endedAt);

  findByProjects = async (projectIds: readonly string[], period: Period) => {
    const found = [...new Set(projectIds)].map((projectId) =>
      this.findByProject(projectId, period),
    );
    return (await Promise.all(found)).flat();
  };

  findByPerson = async (
    personId: string,
    { from = Number.NEGATIVE_INFINITY, to = Number.POSITIVE_INFINITY }: Period,
  ) =>
    this.where((row) => row.personId === personId).filter(
      ({ endedAt }) => endedAt >= from && endedAt < to,
    );

  findByIds = async (
    uuids: readonly string[],
    { from = Number.NEGATIVE_INFINITY, to = Number.POSITIVE_INFINITY }: Period,
  ) =>
    this.where((row) => uuids.includes(row.uuid)).filter(
      ({ endedAt }) => endedAt >= from && endedAt < to,
    );

  findTouching = async (projectId: string, period: Period) =>
    (await this.findByProject(projectId, {})).filter((work) =>
      touches(work, period),
    );

  findElsewhere = async (
    projectId: string,
    people: readonly string[],
    period: Period,
  ) =>
    this.where(
      (row) => row.projectId !== projectId && people.includes(row.personId),
    ).filter((work) => touches(work, period));

  findLast = async (projectId: string) =>
    (await this.findByProject(projectId, {}))[0];
}

const touches = (
  { busy }: WorkAr,
  { from = Number.NEGATIVE_INFINITY, to = Number.POSITIVE_INFINITY }: Period,
) => busy.to >= from && busy.from < to;
